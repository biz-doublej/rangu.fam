import { randomInt } from 'node:crypto'
import { and, eq, ne } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { leagueGames, leagueMatches, leaguePogAwards, leaguePredictionMarkets, leagueSeasons, leagueTeams, type LeagueMatch } from '@/db/schema/league'
import { LeagueError } from './http'
import { matchScore, planBracket, setsToWin, type BracketMatch, type Pairing } from './bracket'
import { openMarket, settleMarket, voidMarket, type Tx } from './predictions'
import { marketResult } from './settle'
import { drawSchedule } from './schedule'
import { computeStandings, tiedGroups, type StandingsMatch } from './standings'
import { withDefaultRules, type MarketKind, type MatchOutcome, type MatchStage } from './types'

type Values = Partial<LeagueMatch>

/*
 * 잠금 순서는 항상 시즌 → 경기 → 마켓이다. 경기 결과가 파이널 라운드 대진까지 바꾸므로
 * 시즌 행을 먼저 잠가 운영진 여러 명의 작업을 한 줄로 세운다.
 */
export async function lockMatch(tx: Tx, id: string) {
  const [found] = await tx.select({ seasonId: leagueMatches.seasonId }).from(leagueMatches).where(eq(leagueMatches.id, id)).limit(1)
  if (!found) throw new LeagueError('경기를 찾을 수 없습니다.', 404)
  await tx.select({ id: leagueSeasons.id }).from(leagueSeasons).where(eq(leagueSeasons.id, found.seasonId)).for('update')
  const [match] = await tx.select().from(leagueMatches).where(eq(leagueMatches.id, id)).for('update')
  if (!match) throw new LeagueError('경기를 찾을 수 없습니다.', 404)
  return match
}

const marketsOf = (tx: Tx, matchId: string) => tx.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.matchId, matchId))

function assertPairing(match: Pick<LeagueMatch, 'stage' | 'status' | 'blueTeamId' | 'redTeamId'>) {
  if (match.blueTeamId && match.blueTeamId === match.redTeamId) throw new LeagueError('서로 다른 두 팀을 골라 주세요.')
  const teamsRequired = match.stage === 'regular' || match.stage === 'tiebreak' || match.stage === 'event' || match.status === 'live'
  if (teamsRequired && !(match.blueTeamId && match.redTeamId)) throw new LeagueError('두 팀을 모두 골라 주세요.')
}

/** 팀이 정해진 예정 경기에는 승리 팀 예측을 자동으로 연다. */
async function ensureWinnerMarket(tx: Tx, match: LeagueMatch) {
  if (match.status === 'scheduled' && match.blueTeamId && match.redTeamId) await openMarket(tx, match, 'winner')
}

export async function createMatch(tx: Tx, seasonId: string, values: Values): Promise<LeagueMatch> {
  const [season] = await tx.select().from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).for('update')
  if (!season) throw new LeagueError('시즌을 찾을 수 없습니다.', 404)
  const stage = values.stage as MatchStage
  const { bestOf } = withDefaultRules(season.rules)
  assertPairing({ stage, status: values.status ?? 'scheduled', blueTeamId: values.blueTeamId ?? null, redTeamId: values.redTeamId ?? null })
  const [match] = await tx.insert(leagueMatches).values({ bestOf: stage === 'event' || stage === 'tiebreak' ? 1 : bestOf[stage], ...values, stage, seasonId }).returning()
  await ensureWinnerMarket(tx, match)
  if (stage === 'regular') await clearPlayoffs(tx, seasonId)
  return match
}

/** 경기 행을 고치고, 바뀐 내용에 맞춰 예측 마켓도 정리한다. */
export async function applyMatchChange(tx: Tx, current: LeagueMatch, values: Values): Promise<LeagueMatch> {
  // 중단은 진행 중인 경기에만 있다
  if ((values.status ?? current.status) !== 'live') values = { ...values, isPaused: false }
  const [match] = await tx.update(leagueMatches).set({ ...values, updatedAt: new Date() }).where(eq(leagueMatches.id, current.id)).returning()
  const repaired = match.blueTeamId !== current.blueTeamId || match.redTeamId !== current.redTeamId || match.bestOf !== current.bestOf
  if (repaired || match.status === 'canceled') {
    // 선택지가 더는 맞지 않는다
    for (const market of await marketsOf(tx, match.id)) await voidMarket(tx, market.id, match.seasonId, 'canceled')
  } else {
    if (match.status === 'live' && current.status !== 'live') await setMarketStatus(tx, match.id, 'open', 'locked')
    if (match.status === 'scheduled' && current.status === 'live') await setMarketStatus(tx, match.id, 'locked', 'open')
    if (match.scheduledAt?.getTime() !== current.scheduledAt?.getTime()) {
      await tx.update(leaguePredictionMarkets).set({ locksAt: match.scheduledAt, updatedAt: new Date() }).where(and(eq(leaguePredictionMarkets.matchId, match.id), eq(leaguePredictionMarkets.status, 'open')))
    }
  }
  await ensureWinnerMarket(tx, match)
  return match
}

const setMarketStatus = (tx: Tx, matchId: string, from: 'open' | 'locked', to: 'open' | 'locked') =>
  tx.update(leaguePredictionMarkets).set({ status: to, updatedAt: new Date() }).where(and(eq(leaguePredictionMarkets.matchId, matchId), eq(leaguePredictionMarkets.status, from)))

export async function updateMatch(id: string, values: Values, db = getDb()): Promise<LeagueMatch> {
  return db.transaction(async (tx) => {
    const current = await lockMatch(tx, id)
    const fixed = (['stage', 'blueTeamId', 'redTeamId', 'bestOf', 'status'] as const).some((key) => key in values && values[key] !== current[key])
    if (current.status === 'done' && fixed) throw new LeagueError('끝난 경기의 팀·방식·상태는 바꿀 수 없습니다. 결과 정정을 먼저 눌러 주세요.', 409)
    if (values.isPaused && (values.status ?? current.status) !== 'live') throw new LeagueError('진행 중인 경기만 중단할 수 있습니다.', 409)
    if (fixed && ('blueTeamId' in values || 'redTeamId' in values || 'bestOf' in values)) {
      const [game] = await tx.select({ id: leagueGames.id }).from(leagueGames).where(eq(leagueGames.matchId, id)).limit(1)
      const pairingChanged = (['blueTeamId', 'redTeamId', 'bestOf'] as const).some((key) => key in values && values[key] !== current[key])
      if (game && pairingChanged) throw new LeagueError('입력한 세트 기록이 있어 팀과 경기 방식을 바꿀 수 없습니다. 세트 기록을 먼저 지워 주세요.', 409)
    }
    assertPairing({ ...current, ...values })
    const match = await applyMatchChange(tx, current, values)
    await syncPlayoffs(tx, match.seasonId)
    return match
  })
}

export interface ManualResult {
  /** 세트 기록이 없을 때 직접 적는 스코어 */
  scoreBlue?: number
  scoreRed?: number
  /** 몰수패한 팀(제25·39조). 예측은 모두 돌려준다. */
  forfeitTeamId?: string
  /** 몰수 사유. 경기 화면에 공개한다. */
  note?: string
}

/** 결과를 확정하고 예측을 정산한 뒤 다음 대진을 채운다. 이미 끝난 경기면 아무것도 하지 않는다. */
export async function finalizeMatch(id: string, manual: ManualResult = {}, db = getDb()) {
  return db.transaction(async (tx) => {
    const match = await lockMatch(tx, id)
    if (match.status === 'done') return { match, alreadyDone: true }
    if (match.status === 'canceled') throw new LeagueError('취소된 경기입니다.', 409)
    const { blueTeamId, redTeamId, bestOf } = match
    if (!blueTeamId || !redTeamId) throw new LeagueError('두 팀이 정해지지 않았습니다.', 409)

    const games = await tx.select().from(leagueGames).where(eq(leagueGames.matchId, id))
    if (manual.forfeitTeamId) {
      const done = await closeWithoutPlay(tx, match, forfeitResult({ ...match, blueTeamId, redTeamId }, manual.forfeitTeamId, games), 'forfeit', manual.note)
      await syncPlayoffs(tx, match.seasonId)
      return { match: done, alreadyDone: false }
    }
    const result = games.some((game) => game.winnerTeamId)
      ? matchScore({ blueTeamId, redTeamId, bestOf, games })
      : manualResult(blueTeamId, redTeamId, bestOf, manual)
    if (!result.winnerTeamId) throw new LeagueError(`승부가 나지 않았습니다. Bo${bestOf}는 한 팀이 ${setsToWin(bestOf)}세트를 이겨야 합니다.`, 409)

    const [done] = await tx.update(leagueMatches).set({ ...result, status: 'done', isPaused: false, finalizedAt: new Date(), updatedAt: new Date() }).where(eq(leagueMatches.id, id)).returning()
    await setMarketStatus(tx, id, 'open', 'locked')
    const played = games.map((game) => ({ ...game, firstBlood: game.objectives?.firstBlood }))
    for (const market of await marketsOf(tx, id)) {
      const answer = marketResult(market.kind as MarketKind, result, played)
      // 기록만으로 알 수 없는 예측은 잠긴 채로 두고 운영진이 직접 정산한다
      if (answer) await settleMarket(tx, market.id, match.seasonId, answer)
    }
    await syncPlayoffs(tx, match.seasonId)
    return { match: done, alreadyDone: false }
  })
}

type MatchScore = { scoreBlue: number; scoreRed: number; winnerTeamId: string | null }

/** 몰수·부전승으로 끝낸다. 제대로 치른 경기가 아니므로 예측은 모두 돌려준다. */
async function closeWithoutPlay(tx: Tx, match: LeagueMatch, result: MatchScore, outcome: MatchOutcome, note?: string) {
  for (const market of await marketsOf(tx, match.id)) await voidMarket(tx, market.id, match.seasonId, 'canceled')
  const [done] = await tx.update(leagueMatches)
    .set({ ...result, status: 'done', isPaused: false, outcome, outcomeNote: note?.trim() || null, finalizedAt: new Date(), updatedAt: new Date() })
    .where(eq(leagueMatches.id, match.id)).returning()
  return done
}

/** 이긴 팀은 필요한 세트를 모두 얻고, 진 팀은 그때까지 이긴 세트를 유지한다. */
function forfeitResult(match: { blueTeamId: string; redTeamId: string; bestOf: number }, forfeitTeamId: string, games: Array<{ winnerTeamId: string | null }>): MatchScore {
  const { blueTeamId, redTeamId, bestOf } = match
  if (forfeitTeamId !== blueTeamId && forfeitTeamId !== redTeamId) throw new LeagueError('이 경기의 팀이 아닙니다.')
  const need = setsToWin(bestOf)
  const kept = Math.min(games.filter((game) => game.winnerTeamId === forfeitTeamId).length, need - 1)
  return forfeitTeamId === blueTeamId ? { scoreBlue: kept, scoreRed: need, winnerTeamId: redTeamId } : { scoreBlue: need, scoreRed: kept, winnerTeamId: blueTeamId }
}

/** 세트 기록이 없을 때 스코어를 직접 받는다. */
function manualResult(blueTeamId: string, redTeamId: string, bestOf: number, { scoreBlue, scoreRed }: ManualResult): MatchScore {
  if (scoreBlue === undefined || scoreRed === undefined) throw new LeagueError('세트 결과를 입력하거나 스코어를 직접 적어 주세요.', 409)
  const need = setsToWin(bestOf)
  const winnerTeamId = scoreBlue === need && scoreRed < need ? blueTeamId : scoreRed === need && scoreBlue < need ? redTeamId : null
  return { scoreBlue, scoreRed, winnerTeamId }
}

/** 재경기(제37조): 세트 기록을 지우고 처음부터 다시 치르도록 예정으로 되돌린다. 건 예측은 그대로 둔다. */
export async function rematch(id: string, db = getDb()) {
  return db.transaction(async (tx) => {
    const match = await lockMatch(tx, id)
    if (match.status !== 'live') throw new LeagueError('진행 중인 경기만 재경기로 돌릴 수 있습니다. 끝난 경기는 결과 정정을 먼저 눌러 주세요.', 409)
    await tx.delete(leagueGames).where(eq(leagueGames.matchId, id))
    const reset = await applyMatchChange(tx, match, { status: 'scheduled', scoreBlue: 0, scoreRed: 0 })
    await syncPlayoffs(tx, match.seasonId)
    return reset
  })
}

/** 정규 리그 대진을 추첨해 경기를 한꺼번에 만든다. 일정은 비워 두고 운영진이 채운다. */
export async function drawRegular(seasonId: string, db = getDb(), random: (max: number) => number = (max) => randomInt(max)) {
  return db.transaction(async (tx) => {
    const [season] = await tx.select({ id: leagueSeasons.id }).from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).for('update')
    if (!season) throw new LeagueError('시즌을 찾을 수 없습니다.', 404)
    const existing = await tx.select({ status: leagueMatches.status }).from(leagueMatches).where(and(eq(leagueMatches.seasonId, seasonId), eq(leagueMatches.stage, 'regular')))
    if (existing.some((match) => match.status !== 'canceled')) throw new LeagueError('이미 만든 정규 리그 경기가 있습니다. 다시 추첨하려면 그 경기를 먼저 지워 주세요.', 409)
    const teams = await tx.select().from(leagueTeams).where(eq(leagueTeams.seasonId, seasonId))
    const entrants = teams.filter((team) => !team.disbandedAt).map((team) => team.id)
    if (entrants.length < 2) throw new LeagueError('팀이 두 팀 이상 있어야 추첨할 수 있습니다.', 409)
    const pairs = drawSchedule(entrants, random)
    for (const [index, pair] of pairs.entries()) await createMatch(tx, seasonId, { stage: 'regular', round: index + 1, ...pair })
    return pairs.length
  })
}

/** 결과 정정: 정산을 되돌리고(환불) 경기를 다시 진행 중으로 연다. 고친 뒤 결과를 확정하면 재정산된다. */
export async function reopenMatch(id: string, db = getDb()) {
  return db.transaction(async (tx) => {
    const match = await lockMatch(tx, id)
    if (match.status !== 'done') throw new LeagueError('끝난 경기만 정정할 수 있습니다.', 409)
    const later = match.stage === 'regular' ? ['tiebreak', 'semi', 'final'] : match.stage === 'tiebreak' ? ['semi', 'final'] : match.stage === 'semi' ? ['final'] : []
    const others = await tx.select().from(leagueMatches).where(and(eq(leagueMatches.seasonId, match.seasonId), ne(leagueMatches.id, id)))
    if (others.some((other) => later.includes(other.stage) && (other.status === 'live' || other.status === 'done'))) {
      throw new LeagueError('이 결과로 정해진 다음 경기가 이미 시작했습니다. 그 경기부터 되돌려 주세요.', 409)
    }
    for (const market of await marketsOf(tx, id)) {
      if (market.status === 'settled') await voidMarket(tx, market.id, match.seasonId, 'correction')
    }
    await tx.delete(leaguePogAwards).where(eq(leaguePogAwards.matchId, id))
    const [reopened] = await tx.update(leagueMatches).set({ status: 'live', winnerTeamId: null, finalizedAt: null, outcome: null, outcomeNote: null, updatedAt: new Date() }).where(eq(leagueMatches.id, id)).returning()
    // 바뀔 수 있는 다음 대진을 비운다
    if (match.stage === 'regular' || match.stage === 'tiebreak') await clearPlayoffs(tx, match.seasonId)
    if (match.stage === 'semi') await syncPlayoffs(tx, match.seasonId)
    return reopened
  })
}

/** 경기를 지운다. 예측에 참여한 사람이 있으면 DB 가 막으므로 취소로 처리해야 한다. */
export async function deleteMatch(id: string, db = getDb()) {
  await db.transaction(async (tx) => {
    const match = await lockMatch(tx, id)
    await tx.delete(leagueMatches).where(eq(leagueMatches.id, id))
    await syncPlayoffs(tx, match.seasonId)
  })
}

/** 운영진이 예측을 하나씩 다룬다: 경기 기록으로 알 수 없는 결과를 정하거나 무효로 한다. */
export async function controlMarket(matchId: string, action: { type: 'open'; kind: MarketKind } | { type: 'settle'; marketId: string; resultKey: string } | { type: 'void'; marketId: string }, db = getDb()) {
  await db.transaction(async (tx) => {
    const match = await lockMatch(tx, matchId)
    if (action.type === 'open') {
      if (!(await openMarket(tx, match, action.kind))) throw new LeagueError('이미 열린 예측입니다.', 409)
      return
    }
    if (!(await marketsOf(tx, matchId)).some((market) => market.id === action.marketId)) throw new LeagueError('예측을 찾을 수 없습니다.', 404)
    if (action.type === 'settle' && match.status !== 'done') throw new LeagueError('경기 결과를 확정한 뒤에 정산할 수 있습니다.', 409)
    const changed = action.type === 'settle'
      ? await settleMarket(tx, action.marketId, match.seasonId, action.resultKey)
      : await voidMarket(tx, action.marketId, match.seasonId, 'canceled')
    if (!changed) throw new LeagueError(action.type === 'settle' ? '이미 정산했거나 무효인 예측입니다.' : '이미 무효인 예측입니다.', 409)
  })
}

const NO_TEAMS: Pairing = { blueTeamId: null, redTeamId: null }
const active = (match: LeagueMatch) => match.status !== 'canceled'

async function assignPairing(tx: Tx, target: LeagueMatch, pairing: Pairing) {
  if (target.status !== 'scheduled') return
  if (target.blueTeamId === pairing.blueTeamId && target.redTeamId === pairing.redTeamId) return
  await applyMatchChange(tx, target, pairing)
}

/** 정규 리그 순위가 다시 열리면 아직 시작하지 않은 파이널 라운드 대진을 비우고 순위 결정전을 취소한다. */
async function clearPlayoffs(tx: Tx, seasonId: string) {
  const [season] = await tx.select({ rules: leagueSeasons.rules }).from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).limit(1)
  const matches = await tx.select().from(leagueMatches).where(eq(leagueMatches.seasonId, seasonId))
  // 운영위가 직접 정한 진출팀은 정규 리그 결과와 상관없이 유지한다
  const chosen = withDefaultRules(season.rules).finalists.length > 0
  for (const match of matches) {
    if ((match.stage === 'semi' || match.stage === 'final') && !chosen) await assignPairing(tx, match, NO_TEAMS)
  }
  await syncTiebreaks(tx, seasonId, matches, [])
}

/**
 * 순위 결정전을 지금 동률에 맞춘다(제29조). 두 팀 동률이면 단판 경기를 만들고, 동률이 풀려 필요 없어진 경기는 취소한다.
 * 3팀 이상은 진행 방식을 운영위가 정하므로 만들지 않고, 운영진이 만든 경기는 그대로 둔다.
 */
async function syncTiebreaks(tx: Tx, seasonId: string, matches: LeagueMatch[], groups: string[][]) {
  const games = matches.filter((match) => match.stage === 'tiebreak' && active(match))
  const between = (match: LeagueMatch, group: string[]) => group.includes(match.blueTeamId!) && group.includes(match.redTeamId!)
  for (const match of games) {
    if (match.status === 'scheduled' && !groups.some((group) => between(match, group))) await applyMatchChange(tx, match, { status: 'canceled' })
  }
  for (const group of groups) {
    if (group.length !== 2 || games.some((match) => between(match, group))) continue
    await createMatch(tx, seasonId, { stage: 'tiebreak', round: games.length + 1, blueTeamId: group[0], redTeamId: group[1] })
  }
}

/** 순위와 준결승 결과로 순위 결정전과 파이널 라운드 대진을 채운다. 아직 정할 수 없으면 그대로 둔다. 시즌 행을 잠근 상태에서 부른다. */
export async function syncPlayoffs(tx: Tx, seasonId: string): Promise<void> {
  const [season] = await tx.select().from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).limit(1)
  const teams = await tx.select({ id: leagueTeams.id, disbandedAt: leagueTeams.disbandedAt }).from(leagueTeams).where(eq(leagueTeams.seasonId, seasonId))
  const matches = await tx.select().from(leagueMatches).where(eq(leagueMatches.seasonId, seasonId))
  const rules = withDefaultRules(season.rules)
  const inputs = matches as unknown as Array<StandingsMatch & BracketMatch>
  const standings = computeStandings(teams.map((team) => team.id), inputs, rules)
  const plan = planBracket(standings, inputs, rules.finalists)
  if (plan.blockedBy === 'regular_unfinished') return
  // 운영위가 진출팀을 정했으면 순위를 더 가리지 않는다
  await syncTiebreaks(tx, seasonId, matches, rules.finalists.length ? [] : tiedGroups(standings))
  if (!plan.ready) return
  if (season.status === 'regular') await tx.update(leagueSeasons).set({ status: 'playoffs', updatedAt: new Date() }).where(eq(leagueSeasons.id, seasonId))

  const fill = async (stage: 'semi' | 'final', round: number, pairing: Pairing) => {
    const target = matches.find((match) => match.stage === stage && match.round === round && active(match))
    if (target) await assignPairing(tx, target, pairing)
    else await createMatch(tx, seasonId, { stage, round, ...pairing })
  }
  for (const [index, pairing] of plan.semis.entries()) await fill('semi', index + 1, pairing)
  await fill('final', 1, plan.final)
  for (const match of matches) {
    const extra = (match.stage === 'semi' && match.round > plan.semis.length) || (match.stage === 'final' && match.round > 1)
    if (extra && match.status === 'scheduled') await applyMatchChange(tx, match, { status: 'canceled' })
  }
  if (await applyWalkovers(tx, seasonId, teams.filter((team) => team.disbandedAt).map((team) => team.id))) await syncPlayoffs(tx, seasonId)
}

/** 파이널 라운드 경기 전에 해체한 팀의 상대는 경기 없이 이긴다(제46조). 다른 팀을 대신 올리지 않는다. */
async function applyWalkovers(tx: Tx, seasonId: string, disbanded: string[]): Promise<boolean> {
  if (!disbanded.length) return false
  const matches = await tx.select().from(leagueMatches).where(and(eq(leagueMatches.seasonId, seasonId), eq(leagueMatches.status, 'scheduled')))
  let changed = false
  for (const match of matches) {
    if ((match.stage !== 'semi' && match.stage !== 'final') || !match.blueTeamId || !match.redTeamId) continue
    const [blueOut, redOut] = [match.blueTeamId, match.redTeamId].map((id) => disbanded.includes(id))
    // 둘 다 해체했으면 운영위가 정한다
    if (blueOut === redOut) continue
    await closeWithoutPlay(tx, match, { scoreBlue: 0, scoreRed: 0, winnerTeamId: blueOut ? match.redTeamId : match.blueTeamId }, 'walkover', '상대 팀 해체')
    changed = true
  }
  return changed
}

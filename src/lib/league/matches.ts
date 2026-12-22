import { and, eq, ne } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { leagueGames, leagueMatches, leaguePogAwards, leaguePredictionMarkets, leagueSeasons, leagueTeams, type LeagueMatch } from '@/db/schema/league'
import { LeagueError } from './http'
import { matchScore, planBracket, setsToWin, type Pairing } from './bracket'
import { openMarket, settleMarket, voidMarket, type Tx } from './predictions'
import { marketResult } from './settle'
import { computeStandings, type StandingsMatch } from './standings'
import { withDefaultRules, type MarketKind, type MatchStage } from './types'

type Values = Partial<LeagueMatch>

/*
 * 잠금 순서는 항상 시즌 → 경기 → 마켓이다. 경기 결과가 플레이오프 대진까지 바꾸므로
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
  const teamsRequired = match.stage === 'regular' || match.stage === 'event' || match.status === 'live'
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
  const [match] = await tx.insert(leagueMatches).values({ bestOf: stage === 'event' ? 1 : bestOf[stage], ...values, stage, seasonId }).returning()
  await ensureWinnerMarket(tx, match)
  if (stage === 'regular') await clearPlayoffs(tx, seasonId)
  return match
}

/** 경기 행을 고치고, 바뀐 내용에 맞춰 예측 마켓도 정리한다. */
export async function applyMatchChange(tx: Tx, current: LeagueMatch, values: Values): Promise<LeagueMatch> {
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

/** 결과를 확정하고 예측을 정산한 뒤 플레이오프 대진을 채운다. 이미 끝난 경기면 아무것도 하지 않는다. */
export async function finalizeMatch(id: string, manual: { scoreBlue?: number; scoreRed?: number } = {}, db = getDb()) {
  return db.transaction(async (tx) => {
    const match = await lockMatch(tx, id)
    if (match.status === 'done') return { match, alreadyDone: true }
    if (match.status === 'canceled') throw new LeagueError('취소된 경기입니다.', 409)
    const { blueTeamId, redTeamId, bestOf } = match
    if (!blueTeamId || !redTeamId) throw new LeagueError('두 팀이 정해지지 않았습니다.', 409)

    const games = await tx.select().from(leagueGames).where(eq(leagueGames.matchId, id))
    const result = games.some((game) => game.winnerTeamId)
      ? matchScore({ blueTeamId, redTeamId, bestOf, games })
      : manualResult(blueTeamId, redTeamId, bestOf, manual)
    if (!result.winnerTeamId) throw new LeagueError(`승부가 나지 않았습니다. Bo${bestOf}는 한 팀이 ${setsToWin(bestOf)}세트를 이겨야 합니다.`, 409)

    const [done] = await tx.update(leagueMatches).set({ ...result, status: 'done', finalizedAt: new Date(), updatedAt: new Date() }).where(eq(leagueMatches.id, id)).returning()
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

/** 세트 기록이 없을 때(몰수 등) 스코어를 직접 받는다. */
function manualResult(blueTeamId: string, redTeamId: string, bestOf: number, { scoreBlue, scoreRed }: { scoreBlue?: number; scoreRed?: number }) {
  if (scoreBlue === undefined || scoreRed === undefined) throw new LeagueError('세트 결과를 입력하거나 스코어를 직접 적어 주세요.', 409)
  const need = setsToWin(bestOf)
  const winnerTeamId = scoreBlue === need && scoreRed < need ? blueTeamId : scoreRed === need && scoreBlue < need ? redTeamId : null
  return { scoreBlue, scoreRed, winnerTeamId }
}

/** 결과 정정: 정산을 되돌리고(환불) 경기를 다시 진행 중으로 연다. 고친 뒤 결과를 확정하면 재정산된다. */
export async function reopenMatch(id: string, db = getDb()) {
  return db.transaction(async (tx) => {
    const match = await lockMatch(tx, id)
    if (match.status !== 'done') throw new LeagueError('끝난 경기만 정정할 수 있습니다.', 409)
    const later = match.stage === 'regular' ? ['semi', 'final'] : match.stage === 'semi' ? ['final'] : []
    const others = await tx.select().from(leagueMatches).where(and(eq(leagueMatches.seasonId, match.seasonId), ne(leagueMatches.id, id)))
    if (others.some((other) => later.includes(other.stage) && (other.status === 'live' || other.status === 'done'))) {
      throw new LeagueError('이 결과로 정해진 다음 경기가 이미 시작했습니다. 그 경기부터 되돌려 주세요.', 409)
    }
    for (const market of await marketsOf(tx, id)) {
      if (market.status === 'settled') await voidMarket(tx, market.id, match.seasonId, 'correction')
    }
    await tx.delete(leaguePogAwards).where(eq(leaguePogAwards.matchId, id))
    const [reopened] = await tx.update(leagueMatches).set({ status: 'live', winnerTeamId: null, finalizedAt: null, updatedAt: new Date() }).where(eq(leagueMatches.id, id)).returning()
    // 바뀔 수 있는 다음 대진을 비운다
    if (match.stage === 'regular') await clearPlayoffs(tx, match.seasonId)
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

async function assignPairing(tx: Tx, matches: LeagueMatch[], stage: 'semi' | 'final', pairing: Pairing) {
  const target = matches.find((match) => match.stage === stage && match.status !== 'canceled')
  if (!target || target.status !== 'scheduled') return
  if (target.blueTeamId === pairing.blueTeamId && target.redTeamId === pairing.redTeamId) return
  await applyMatchChange(tx, target, pairing)
}

/** 예선이 다시 진행 중이 되면 아직 시작하지 않은 플레이오프 대진을 비운다. */
async function clearPlayoffs(tx: Tx, seasonId: string) {
  const matches = await tx.select().from(leagueMatches).where(eq(leagueMatches.seasonId, seasonId))
  for (const stage of ['semi', 'final'] as const) await assignPairing(tx, matches, stage, { blueTeamId: null, redTeamId: null })
}

/** 예선 순위와 플레이오프 결과로 대진을 채운다. 아직 정할 수 없으면 그대로 둔다. 시즌 행을 잠근 상태에서 부른다. */
export async function syncPlayoffs(tx: Tx, seasonId: string) {
  const [season] = await tx.select().from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).limit(1)
  const teams = await tx.select({ id: leagueTeams.id }).from(leagueTeams).where(eq(leagueTeams.seasonId, seasonId))
  const matches = await tx.select().from(leagueMatches).where(eq(leagueMatches.seasonId, seasonId))
  const games = await tx.select({ matchId: leagueGames.matchId, winnerTeamId: leagueGames.winnerTeamId, durationSec: leagueGames.durationSec })
    .from(leagueGames).innerJoin(leagueMatches, eq(leagueMatches.id, leagueGames.matchId)).where(eq(leagueMatches.seasonId, seasonId))
  const rules = withDefaultRules(season.rules)
  const inputs = matches.map((match) => ({ ...match, games: games.filter((game) => game.matchId === match.id) }) as unknown as StandingsMatch)
  const plan = planBracket(computeStandings(teams.map((team) => team.id), inputs, rules), inputs)
  if (!plan.ready) return
  if (season.status === 'regular') await tx.update(leagueSeasons).set({ status: 'playoffs', updatedAt: new Date() }).where(eq(leagueSeasons.id, seasonId))
  for (const stage of ['semi', 'final'] as const) {
    if (matches.some((match) => match.stage === stage && match.status !== 'canceled')) await assignPairing(tx, matches, stage, plan[stage])
    else await createMatch(tx, seasonId, { stage, ...plan[stage] })
  }
}

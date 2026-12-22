import { and, eq, inArray, sql } from 'drizzle-orm'
import { getDb, type DB } from '@/db/client'
import {
  leagueMatches, leaguePointsLedger, leaguePredictionMarkets, leaguePredictions, leagueSeasons, leagueTeams,
  type LeagueMarket, type LeagueMatch,
} from '@/db/schema/league'
import { LeagueError } from './http'
import { setsToWin } from './bracket'
import { canSettle, refundBets, reversePayouts, settleBets, type Payout } from './settle'
import { kstDay } from './time'
import { withDefaultRules, type LeagueRules, type MarketKind, type MarketOption, type MarketStatus } from './types'
import { isUuid } from './validate'

export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]
type Reason = 'signup' | 'daily' | 'stake' | 'payout' | 'refund' | 'admin'

/**
 * 원장에 한 줄 쓴다. (시즌, 사용자, 사유, refId) 가 유니크라 같은 일로 두 번 지급되지 않는다.
 * @returns 이번에 새로 적었으면 true
 */
async function record(tx: Tx, entry: { seasonId: string; userId: string; delta: number; reason: Reason; refType?: string; refId: string }): Promise<boolean> {
  const rows = await tx.insert(leaguePointsLedger).values(entry).onConflictDoNothing().returning({ id: leaguePointsLedger.id })
  return rows.length > 0
}

/** 한 사용자의 잔액을 읽고 쓰는 동안 다른 요청이 끼어들지 못하게 한다. */
const lockWallet = (tx: Tx, seasonId: string, userId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`league-wallet:${seasonId}:${userId}`}, 0))`)

export async function balanceOf(db: DB | Tx, seasonId: string, userId: string): Promise<number> {
  const [row] = await db.select({ total: sql<number>`coalesce(sum(${leaguePointsLedger.delta}), 0)::int` }).from(leaguePointsLedger)
    .where(and(eq(leaguePointsLedger.seasonId, seasonId), eq(leaguePointsLedger.userId, userId)))
  return row.total
}

const signUp = (tx: Tx, seasonId: string, userId: string, rules: LeagueRules) =>
  record(tx, { seasonId, userId, delta: rules.points.signup, reason: 'signup', refId: 'signup' })

async function activeSeason(tx: Tx, seasonId: string) {
  const [season] = await tx.select().from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).limit(1)
  if (!season || season.status === 'draft' || season.status === 'done') throw new LeagueError('진행 중인 시즌이 아닙니다.', 409)
  return withDefaultRules(season.rules)
}

/** 첫 참여 포인트와 오늘(KST) 출석 포인트를 준다. 이미 받았으면 그대로 둔다. */
export async function claimDaily(input: { seasonId: string; userId: string }, now = new Date(), db = getDb()) {
  return db.transaction(async (tx) => {
    const rules = await activeSeason(tx, input.seasonId)
    const joined = await signUp(tx, input.seasonId, input.userId, rules)
    const daily = await record(tx, { ...input, delta: rules.points.daily, reason: 'daily', refId: kstDay(now) })
    return { joined, daily, balance: await balanceOf(tx, input.seasonId, input.userId) }
  })
}

/** @param clock 서버 시각. 마켓 행을 잠근 뒤에 읽어, 기다리는 사이 마감된 베팅을 받지 않는다. */
export async function placeBet(input: { userId: string; marketId: unknown; optionKey: unknown; stake: unknown }, clock = () => new Date(), db = getDb()) {
  const { userId, marketId, optionKey, stake } = input
  if (!isUuid(marketId)) throw new LeagueError('예측을 다시 골라 주세요.')
  if (typeof stake !== 'number' || !Number.isInteger(stake)) throw new LeagueError('포인트는 정수로 입력해 주세요.')
  return db.transaction(async (tx) => {
    const [market] = await tx.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.id, marketId)).for('update')
    if (!market) throw new LeagueError('예측을 찾을 수 없습니다.', 404)
    const [match] = await tx.select().from(leagueMatches).where(eq(leagueMatches.id, market.matchId)).limit(1)
    const rules = await activeSeason(tx, match.seasonId)
    const closed = market.status !== 'open' || match.status !== 'scheduled' || (market.locksAt !== null && clock() >= market.locksAt)
    if (closed) throw new LeagueError('마감된 예측입니다.', 409)
    const option = market.options.find((item) => item.key === optionKey)
    if (!option) throw new LeagueError('선택지를 골라 주세요.')
    if (stake < rules.points.minStake) throw new LeagueError(`${rules.points.minStake}P부터 걸 수 있습니다.`)

    await lockWallet(tx, match.seasonId, userId)
    await signUp(tx, match.seasonId, userId, rules)
    const [existing] = await tx.select({ id: leaguePredictions.id }).from(leaguePredictions).where(and(eq(leaguePredictions.marketId, marketId), eq(leaguePredictions.userId, userId))).limit(1)
    if (existing) throw new LeagueError('이미 이 예측에 참여했습니다.', 409)
    const balance = await balanceOf(tx, match.seasonId, userId)
    if (stake > balance) throw new LeagueError(`포인트가 모자랍니다. 지금 ${balance}P가 있습니다.`)

    await tx.insert(leaguePredictions).values({ marketId, userId, optionKey: option.key, stake })
    await record(tx, { seasonId: match.seasonId, userId, delta: -stake, reason: 'stake', refType: 'market', refId: refOf(market) })
    return { balance: balance - stake }
  })
}

/** 정산 회차까지 붙인 원장 키. 정정 뒤 재정산은 회차가 달라 새 줄로 남는다. */
const refOf = (market: Pick<LeagueMarket, 'id' | 'settleRound'>) => `${market.id}:${market.settleRound}`

async function pay(tx: Tx, seasonId: string, market: LeagueMarket, reason: 'payout' | 'refund', payouts: Payout[]) {
  for (const { userId, amount } of payouts) {
    if (amount !== 0) await record(tx, { seasonId, userId, delta: amount, reason, refType: 'market', refId: refOf(market) })
  }
}

/** 마켓 행을 잠그고 정산한다. 이미 정산됐으면 아무것도 하지 않고 false 를 돌려준다. */
export async function settleMarket(tx: Tx, marketId: string, seasonId: string, resultKey: string): Promise<boolean> {
  const [locked] = await tx.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.id, marketId)).for('update')
  if (!locked || !canSettle(locked.status as MarketStatus, locked.voidReason)) return false
  if (!locked.options.some((option) => option.key === resultKey)) throw new LeagueError('선택지에 없는 결과입니다.')
  const bets = await tx.select().from(leaguePredictions).where(eq(leaguePredictions.marketId, marketId))

  let market = locked
  if (market.status === 'void') {
    // 정정: 앞 회차는 환불까지 끝났으므로 새 회차로 다시 건 다음 정산한다
    market = { ...market, settleRound: market.settleRound + 1 }
    for (const bet of bets) await record(tx, { seasonId, userId: bet.userId, delta: -bet.stake, reason: 'stake', refType: 'market', refId: refOf(market) })
  }
  const { reason, payouts } = settleBets(bets, resultKey)
  await pay(tx, seasonId, market, reason, payouts)
  for (const bet of bets) {
    await tx.update(leaguePredictions).set({ payout: payouts.find((item) => item.userId === bet.userId)?.amount ?? 0, updatedAt: new Date() }).where(eq(leaguePredictions.id, bet.id))
  }
  await tx.update(leaguePredictionMarkets).set({ status: 'settled', resultKey, voidReason: null, settleRound: market.settleRound, updatedAt: new Date() }).where(eq(leaguePredictionMarkets.id, marketId))
  return true
}

/**
 * 마켓을 무효로 하고 돌려준다.
 * - 'canceled': 경기 취소·대진 변경. 끝난 상태라 다시 정산하지 않는다.
 * - 'correction': 결과 정정. 배당을 거두고 건 포인트를 돌려준 뒤 재정산을 기다린다.
 */
export async function voidMarket(tx: Tx, marketId: string, seasonId: string, voidReason: 'canceled' | 'correction'): Promise<boolean> {
  const [market] = await tx.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.id, marketId)).for('update')
  if (!market || (market.status === 'void' && (market.voidReason !== 'correction' || voidReason === 'correction'))) return false
  const bets = await tx.select().from(leaguePredictions).where(eq(leaguePredictions.marketId, marketId))
  // 정정 대기 중이던 마켓은 이미 돌려줬다
  if (market.status !== 'void') await pay(tx, seasonId, market, 'refund', market.status === 'settled' ? reversePayouts(bets) : refundBets(bets))
  await tx.update(leaguePredictions).set({ payout: voidReason === 'canceled' ? sql`${leaguePredictions.stake}` : null, updatedAt: new Date() }).where(eq(leaguePredictions.marketId, marketId))
  await tx.update(leaguePredictionMarkets).set({ status: 'void', voidReason, resultKey: null, updatedAt: new Date() }).where(eq(leaguePredictionMarkets.id, marketId))
  return true
}

async function marketOptions(tx: Tx, kind: MarketKind, match: LeagueMatch): Promise<MarketOption[]> {
  if (!match.blueTeamId || !match.redTeamId) throw new LeagueError('두 팀이 정해진 경기에만 예측을 열 수 있습니다.')
  if (kind === 'duration_30') return [{ key: 'yes', label: '30분 이상' }, { key: 'no', label: '30분 미만' }]
  const teams = await tx.select({ id: leagueTeams.id, name: leagueTeams.name }).from(leagueTeams).where(inArray(leagueTeams.id, [match.blueTeamId, match.redTeamId]))
  const name = (id: string) => teams.find((team) => team.id === id)?.name ?? ''
  if (kind === 'score') {
    const need = setsToWin(match.bestOf)
    const lost = Array.from({ length: need }, (_, index) => index)
    return [
      ...lost.map((sets) => ({ key: `${need}-${sets}`, label: `${name(match.blueTeamId!)} ${need}:${sets}` })),
      ...lost.map((sets) => ({ key: `${sets}-${need}`, label: `${name(match.redTeamId!)} ${need}:${sets}` })),
    ]
  }
  return [match.blueTeamId, match.redTeamId].map((id) => ({ key: id, label: name(id) }))
}

/** 예측을 연다. 같은 종류가 이미 열려 있으면 새로 만들지 않는다. */
export async function openMarket(tx: Tx, match: LeagueMatch, kind: MarketKind): Promise<boolean> {
  if (match.status !== 'scheduled') throw new LeagueError('시작 전 경기에만 예측을 열 수 있습니다.', 409)
  const existing = await tx.select({ status: leaguePredictionMarkets.status, voidReason: leaguePredictionMarkets.voidReason }).from(leaguePredictionMarkets).where(and(eq(leaguePredictionMarkets.matchId, match.id), eq(leaguePredictionMarkets.kind, kind)))
  // 정정 대기 중인 예측은 다시 정산될 예정이므로 살아 있는 것으로 본다
  if (existing.some((market) => market.status !== 'void' || market.voidReason === 'correction')) return false
  await tx.insert(leaguePredictionMarkets).values({ matchId: match.id, kind, options: await marketOptions(tx, kind, match), locksAt: match.scheduledAt })
  return true
}

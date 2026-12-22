import { unstable_cache } from 'next/cache'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { getDb } from '@/db/client'
import {
  leagueClips, leagueDraftActions, leagueGames, leagueMatches, leaguePlayerStats, leaguePogAwards, leaguePogVotes,
  leaguePointsLedger, leaguePredictionMarkets, leaguePredictions, leagueSeasons,
} from '@/db/schema/league'
import { wikiUsers } from '@/db/schema/wiki'
import { LEAGUE_TAG, isMissingTable } from './http'
import { awardClosedPogs } from './pog'
import { balanceOf } from './predictions'
import { kstDay } from './time'
import type { StatLine } from './games'
import type { ClipProvider, GoldPoint, MarketKind, MarketOption, MarketStatus, MatchObjectives, Side } from './types'

// ── 세트 상세 ─────────────────────────────────────────────────────
export interface DraftView { order: number; side: Side; type: 'ban' | 'pick'; championKey: string; playerId: string | null }
export interface GameDetail {
  id: string
  matchId: string
  gameNo: number
  blueTeamId: string
  redTeamId: string
  winnerTeamId: string | null
  durationSec: number | null
  blueKills: number
  redKills: number
  blueGold: number
  redGold: number
  objectives: MatchObjectives | null
  goldTimeline: GoldPoint[] | null
  screenshotUrl: string | null
  draft: DraftView[]
  stats: Array<StatLine & { teamId: string }>
}

export async function readGames(matchIds: string[], db = getDb()): Promise<GameDetail[]> {
  if (!matchIds.length) return []
  const games = await db.select().from(leagueGames).where(inArray(leagueGames.matchId, matchIds)).orderBy(asc(leagueGames.gameNo))
  if (!games.length) return []
  const ids = games.map((game) => game.id)
  const [draft, stats] = await Promise.all([
    db.select().from(leagueDraftActions).where(inArray(leagueDraftActions.gameId, ids)).orderBy(asc(leagueDraftActions.order)),
    db.select().from(leaguePlayerStats).where(inArray(leaguePlayerStats.gameId, ids)),
  ])
  return games.map((game) => ({
    id: game.id, matchId: game.matchId, gameNo: game.gameNo, blueTeamId: game.blueTeamId, redTeamId: game.redTeamId, winnerTeamId: game.winnerTeamId, durationSec: game.durationSec,
    blueKills: game.blueKills, redKills: game.redKills, blueGold: game.blueGold, redGold: game.redGold,
    objectives: game.objectives, goldTimeline: game.goldTimeline, screenshotUrl: game.screenshotUrl,
    draft: draft.filter((row) => row.gameId === game.id).map(({ order, side, type, championKey, playerId }) => ({ order, side: side as Side, type: type as 'ban' | 'pick', championKey, playerId })),
    stats: stats.filter((row) => row.gameId === game.id).map(({ playerId, teamId, championKey, kills, deaths, assists, cs, gold, damage, visionScore }) => ({ playerId, teamId, championKey, kills, deaths, assists, cs, gold, damage, visionScore })),
  }))
}
export const loadGames = unstable_cache((matchIds: string[]) => readGames(matchIds), ['league-games'], { revalidate: 30, tags: [LEAGUE_TAG] })

// ── POG·클립 ──────────────────────────────────────────────────────
export interface ClipView { id: string; title: string; url: string; provider: ClipProvider; matchId: string | null; playerId: string | null }
export interface AwardView { matchId: string; playerId: string; votes: number }
export interface Highlights { awards: AwardView[]; clips: ClipView[]; pogVotes: Array<{ matchId: string; playerId: string; votes: number }> }

/** 시즌의 POG 와 클립. 마감이 지난 POG 투표는 읽을 때 확정한다. */
export const loadHighlights = unstable_cache(
  async (seasonId: string): Promise<Highlights> => {
    const db = getDb()
    await awardClosedPogs(seasonId)
    const inSeason = eq(leagueMatches.seasonId, seasonId)
    const [awards, clips, pogVotes] = await Promise.all([
      db.select({ matchId: leaguePogAwards.matchId, playerId: leaguePogAwards.playerId, votes: leaguePogAwards.votes }).from(leaguePogAwards)
        .innerJoin(leagueMatches, eq(leagueMatches.id, leaguePogAwards.matchId)).where(inSeason).orderBy(desc(leagueMatches.finalizedAt)),
      db.select({ id: leagueClips.id, title: leagueClips.title, url: leagueClips.url, provider: leagueClips.provider, matchId: leagueClips.matchId, playerId: leagueClips.playerId })
        .from(leagueClips).where(eq(leagueClips.seasonId, seasonId)).orderBy(desc(leagueClips.createdAt)),
      db.select({ matchId: leaguePogVotes.matchId, playerId: leaguePogVotes.playerId, votes: sql<number>`count(*)::int` }).from(leaguePogVotes)
        .innerJoin(leagueMatches, eq(leagueMatches.id, leaguePogVotes.matchId)).where(inSeason).groupBy(leaguePogVotes.matchId, leaguePogVotes.playerId),
    ])
    return { awards, clips: clips as ClipView[], pogVotes }
  },
  ['league-highlights'],
  { revalidate: 30, tags: [LEAGUE_TAG] }
)

export async function readMyPogVote(matchId: string, userId: string, db = getDb()): Promise<string | null> {
  const [vote] = await db.select({ playerId: leaguePogVotes.playerId }).from(leaguePogVotes).where(and(eq(leaguePogVotes.matchId, matchId), eq(leaguePogVotes.voterId, userId))).limit(1)
  return vote?.playerId ?? null
}

// ── 승부예측 ──────────────────────────────────────────────────────
export interface MarketView {
  id: string
  matchId: string
  kind: MarketKind
  options: Array<MarketOption & { stake: number; count: number }>
  locksAt: string | null
  status: MarketStatus
  resultKey: string | null
  voidReason: string | null
  /** 서버 시간 기준으로 지금 걸 수 있는지 */
  isOpen: boolean
  mine: { optionKey: string; stake: number; payout: number | null } | null
}
export interface RankRow { userId: string; name: string; balance: number }
export interface LedgerRow { id: string; delta: number; reason: string; matchId: string | null; createdAt: string }
export interface Wallet { joined: boolean; balance: number; claimedToday: boolean; ledger: LedgerRow[] }

export async function readMarkets(seasonId: string, db = getDb()): Promise<MarketView[]> {
  const [markets, pools] = await Promise.all([
    db.select({ market: leaguePredictionMarkets, matchStatus: leagueMatches.status }).from(leaguePredictionMarkets)
      .innerJoin(leagueMatches, eq(leagueMatches.id, leaguePredictionMarkets.matchId)).where(eq(leagueMatches.seasonId, seasonId))
      .orderBy(sql`${leagueMatches.scheduledAt} asc nulls last`, asc(leagueMatches.createdAt), asc(leaguePredictionMarkets.createdAt)),
    db.select({ marketId: leaguePredictions.marketId, optionKey: leaguePredictions.optionKey, stake: sql<number>`sum(${leaguePredictions.stake})::int`, count: sql<number>`count(*)::int` })
      .from(leaguePredictions).innerJoin(leaguePredictionMarkets, eq(leaguePredictionMarkets.id, leaguePredictions.marketId))
      .innerJoin(leagueMatches, eq(leagueMatches.id, leaguePredictionMarkets.matchId)).where(eq(leagueMatches.seasonId, seasonId))
      .groupBy(leaguePredictions.marketId, leaguePredictions.optionKey),
  ])
  return markets.map(({ market, matchStatus }) => ({
    id: market.id, matchId: market.matchId, kind: market.kind as MarketKind, locksAt: market.locksAt?.toISOString() ?? null,
    status: market.status as MarketStatus, resultKey: market.resultKey, voidReason: market.voidReason,
    options: market.options.map((option) => {
      const pool = pools.find((row) => row.marketId === market.id && row.optionKey === option.key)
      return { ...option, stake: pool?.stake ?? 0, count: pool?.count ?? 0 }
    }),
    isOpen: market.status === 'open' && matchStatus === 'scheduled',
    mine: null,
  }))
}
const cachedMarkets = unstable_cache((seasonId: string) => readMarkets(seasonId), ['league-markets'], { revalidate: 10, tags: [LEAGUE_TAG] })

/** 마감 여부와 내 예측은 캐시하지 않고 요청마다 붙인다. */
export async function loadMarkets(seasonId: string, userId: string | null, now = Date.now()): Promise<MarketView[]> {
  const markets = await cachedMarkets(seasonId)
  const mine = userId && markets.length
    ? await getDb().select().from(leaguePredictions).where(and(eq(leaguePredictions.userId, userId), inArray(leaguePredictions.marketId, markets.map((market) => market.id))))
    : []
  return markets.map((market) => {
    const bet = mine.find((row) => row.marketId === market.id)
    return {
      ...market,
      isOpen: market.isOpen && (market.locksAt === null || now < new Date(market.locksAt).getTime()),
      mine: bet ? { optionKey: bet.optionKey, stake: bet.stake, payout: bet.payout } : null,
    }
  })
}

/** 포인트 순위. 걸어 둔 포인트는 빠진 잔액 기준이다. */
export const loadRanking = unstable_cache(
  async (seasonId: string): Promise<RankRow[]> => {
    const total = sql<number>`sum(${leaguePointsLedger.delta})::int`
    const rows = await getDb().select({ userId: leaguePointsLedger.userId, balance: total, displayName: wikiUsers.displayName, username: wikiUsers.username })
      .from(leaguePointsLedger).leftJoin(wikiUsers, eq(wikiUsers.id, leaguePointsLedger.userId)).where(eq(leaguePointsLedger.seasonId, seasonId))
      .groupBy(leaguePointsLedger.userId, wikiUsers.displayName, wikiUsers.username).orderBy(desc(total), asc(leaguePointsLedger.userId)).limit(50)
    return rows.map((row) => ({ userId: row.userId, balance: row.balance, name: row.displayName || row.username || '탈퇴한 사용자' }))
  },
  ['league-ranking'],
  { revalidate: 30, tags: [LEAGUE_TAG] }
)

export async function readWallet(seasonId: string, userId: string, now = new Date(), db = getDb()): Promise<Wallet> {
  const own = and(eq(leaguePointsLedger.seasonId, seasonId), eq(leaguePointsLedger.userId, userId))
  const [balance, [flags], rows] = await Promise.all([
    balanceOf(db, seasonId, userId),
    db.select({
      joined: sql<boolean>`coalesce(bool_or(${leaguePointsLedger.reason} = 'signup'), false)`,
      claimedToday: sql<boolean>`coalesce(bool_or(${leaguePointsLedger.reason} = 'daily' and ${leaguePointsLedger.refId} = ${kstDay(now)}), false)`,
    }).from(leaguePointsLedger).where(own),
    // ref_id 는 '마켓 id:회차' 이므로 앞부분으로 경기를 찾는다
    db.select({ id: leaguePointsLedger.id, delta: leaguePointsLedger.delta, reason: leaguePointsLedger.reason, createdAt: leaguePointsLedger.createdAt, matchId: leaguePredictionMarkets.matchId })
      .from(leaguePointsLedger).leftJoin(leaguePredictionMarkets, sql`${leaguePointsLedger.refType} = 'market' and ${leaguePredictionMarkets.id}::text = split_part(${leaguePointsLedger.refId}, ':', 1)`)
      .where(own).orderBy(desc(leaguePointsLedger.createdAt), desc(leaguePointsLedger.id)).limit(50),
  ])
  return { balance, ...flags, ledger: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })) }
}

/** 관리자 입력 화면용. 시즌 상태와 상관없이 읽는다. */
export async function readMatchSeason(matchId: string, db = getDb()): Promise<string | null> {
  const [row] = await db.select({ seasonId: leagueMatches.seasonId }).from(leagueMatches).innerJoin(leagueSeasons, eq(leagueSeasons.id, leagueMatches.seasonId)).where(eq(leagueMatches.id, matchId)).limit(1)
    .catch((error) => { if (isMissingTable(error)) return []; throw error })
  return row?.seasonId ?? null
}

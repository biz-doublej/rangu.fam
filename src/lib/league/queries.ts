import { unstable_cache } from 'next/cache'
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { getDb } from '@/db/client'
import {
  leagueCheers, leagueGames, leagueMatches, leaguePlayers, leagueSeasons, leagueTeams,
  type LeagueGame, type LeagueMatch, type LeaguePlayer, type LeagueSeason, type LeagueTeam,
} from '@/db/schema/league'
import { wikiUsers } from '@/db/schema/wiki'
import { LEAGUE_TAG, isMissingTable } from './http'
import { computeStandings } from './standings'
import { withDefaultRules, type GameSummary, type LeagueBundle, type MatchView, type PlayerView, type SeasonView, type TeamView } from './types'

/*
 * 루트 레이아웃이 요청 헤더를 읽어 모든 페이지가 동적으로 렌더링된다.
 * 그래서 페이지의 revalidate 대신 DB 조회 결과를 여기서 30초 캐시한다.
 */
const iso = (value: Date | null) => value?.toISOString() ?? null

export const toSeasonView = (row: LeagueSeason): SeasonView => ({
  id: row.id, slug: row.slug, name: row.name, status: row.status as SeasonView['status'],
  rules: withDefaultRules(row.rules), startsAt: iso(row.startsAt), endsAt: iso(row.endsAt),
})
const toTeamView = (row: LeagueTeam): TeamView => ({
  id: row.id, slug: row.slug, name: row.name, shortName: row.shortName, color: row.color, colorDark: row.colorDark,
  emblemUrl: row.emblemUrl, motto: row.motto, intro: row.intro, sortOrder: row.sortOrder, disbandedAt: iso(row.disbandedAt),
})
const toPlayerView = (row: LeaguePlayer): PlayerView => ({
  id: row.id, teamId: row.teamId, nickname: row.nickname,
  riotId: row.riotGameName ? `${row.riotGameName}${row.riotTagLine ? `#${row.riotTagLine}` : ''}` : null,
  role: row.role as PlayerView['role'], isCaptain: row.isCaptain, isMember: row.isMember, isActive: row.isActive, tier: row.tierCache ?? null, mostChamps: row.mostChamps,
})
const toGameSummary = (row: LeagueGame): GameSummary => ({
  id: row.id, matchId: row.matchId, gameNo: row.gameNo, blueTeamId: row.blueTeamId, redTeamId: row.redTeamId,
  winnerTeamId: row.winnerTeamId, durationSec: row.durationSec,
})
const toMatchView = (row: LeagueMatch, games: LeagueGame[]): MatchView => ({
  id: row.id, stage: row.stage as MatchView['stage'], round: row.round, label: row.label,
  blueTeamId: row.blueTeamId, redTeamId: row.redTeamId, bestOf: row.bestOf, scheduledAt: iso(row.scheduledAt),
  status: row.status as MatchView['status'], winnerTeamId: row.winnerTeamId, scoreBlue: row.scoreBlue, scoreRed: row.scoreRed,
  streamUrl: row.streamUrl, discordUrl: row.discordUrl, finalizedAt: iso(row.finalizedAt),
  isPaused: row.isPaused, supervisor: row.supervisor, outcome: row.outcome as MatchView['outcome'], outcomeNote: row.outcomeNote,
  games: games.filter((game) => game.matchId === row.id).map(toGameSummary),
})

const ROLE_ORDER = ['TOP', 'JGL', 'MID', 'ADC', 'SUP', 'SUB', 'HEAD', 'COACH']

export async function readBundle(seasonId: string, db = getDb()): Promise<LeagueBundle | null> {
  const [season] = await db.select().from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).limit(1)
  if (!season) return null
  const [teams, players, matches] = await Promise.all([
    db.select().from(leagueTeams).where(eq(leagueTeams.seasonId, seasonId)).orderBy(asc(leagueTeams.sortOrder), asc(leagueTeams.createdAt)),
    db.select().from(leaguePlayers).where(eq(leaguePlayers.seasonId, seasonId)).orderBy(asc(leaguePlayers.createdAt)),
    db.select().from(leagueMatches).where(eq(leagueMatches.seasonId, seasonId))
      .orderBy(sql`${leagueMatches.scheduledAt} asc nulls last`, asc(leagueMatches.round), asc(leagueMatches.createdAt)),
  ])
  const games = matches.length
    ? await db.select().from(leagueGames).where(inArray(leagueGames.matchId, matches.map((match) => match.id))).orderBy(asc(leagueGames.gameNo))
    : []
  return {
    season: toSeasonView(season),
    teams: teams.map(toTeamView),
    players: players.map(toPlayerView).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)),
    matches: matches.map((match) => toMatchView(match, games)),
  }
}

/** 지금 보여줄 시즌: 진행 중인 시즌이 먼저, 없으면 가장 최근에 끝난 시즌. 준비 중(draft)은 숨긴다. */
export async function readCurrentSeasonId(db = getDb()): Promise<string | null> {
  const [row] = await db.select({ id: leagueSeasons.id }).from(leagueSeasons).where(ne(leagueSeasons.status, 'draft'))
    .orderBy(sql`(${leagueSeasons.status} = 'done')`, sql`${leagueSeasons.startsAt} desc nulls last`, desc(leagueSeasons.createdAt)).limit(1)
  return row?.id ?? null
}

/** 현재 시즌 전체. 시즌이 없거나 테이블이 아직 없으면 null (화면은 준비 중으로 보여준다). */
export const loadLeague = unstable_cache(
  async (): Promise<LeagueBundle | null> => {
    try {
      const id = await readCurrentSeasonId()
      return id ? await readBundle(id) : null
    } catch (error) {
      if (isMissingTable(error)) return null
      throw error
    }
  },
  ['league-bundle'],
  { revalidate: 30, tags: [LEAGUE_TAG] }
)

export const standingsOf = (bundle: LeagueBundle) =>
  computeStandings(bundle.teams.map((team) => team.id), bundle.matches, bundle.season.rules)

export interface CheerView {
  id: string
  teamId: string
  author: string
  body: string
  createdAt: string
}

export async function readCheers(seasonId: string, limit: number, db = getDb()): Promise<CheerView[]> {
  const rows = await db
    .select({ id: leagueCheers.id, teamId: leagueCheers.teamId, body: leagueCheers.body, createdAt: leagueCheers.createdAt, displayName: wikiUsers.displayName, username: wikiUsers.username })
    .from(leagueCheers)
    .leftJoin(wikiUsers, eq(wikiUsers.id, leagueCheers.userId))
    .where(and(eq(leagueCheers.seasonId, seasonId), eq(leagueCheers.isHidden, false)))
    .orderBy(desc(leagueCheers.createdAt))
    .limit(limit)
  return rows.map((row) => ({
    id: row.id, teamId: row.teamId, body: row.body, createdAt: row.createdAt.toISOString(), author: row.displayName || row.username || '탈퇴한 사용자',
  }))
}
export const loadCheers = unstable_cache((seasonId: string, limit: number) => readCheers(seasonId, limit), ['league-cheers'], { revalidate: 15, tags: [LEAGUE_TAG] })

export interface LiveSnapshot {
  matches: Array<Pick<MatchView, 'id' | 'status' | 'scoreBlue' | 'scoreRed' | 'winnerTeamId' | 'isPaused'> & {
    /** 예측에 걸린 포인트 합계와 지금 열려 있는 예측 수 */
    pool: number
    openMarkets: number
  }>
}
/** 폴링용. 곧 시작하거나 진행 중이거나 막 끝난 경기와 예측이 열린 경기만 담는다. */
export const loadLive = unstable_cache(
  async (): Promise<LiveSnapshot> => {
    const id = await readCurrentSeasonId().catch((error) => {
      if (isMissingTable(error)) return null
      throw error
    })
    if (!id) return { matches: [] }
    const rows = await getDb()
      .select({ id: leagueMatches.id, status: leagueMatches.status, scoreBlue: leagueMatches.scoreBlue, scoreRed: leagueMatches.scoreRed, winnerTeamId: leagueMatches.winnerTeamId, isPaused: leagueMatches.isPaused,
        pool: sql<number>`(select coalesce(sum(p.stake), 0)::int from league_predictions p join league_prediction_markets m on m.id = p.market_id where m.match_id = league_matches.id)`,
        openMarkets: sql<number>`(select count(*)::int from league_prediction_markets m where m.match_id = league_matches.id and m.status = 'open' and (m.locks_at is null or m.locks_at > now()))`,
      })
      .from(leagueMatches)
      .where(and(eq(leagueMatches.seasonId, id), sql`(${leagueMatches.status} = 'live' or ${leagueMatches.updatedAt} > now() - interval '10 minutes' or ${leagueMatches.scheduledAt} between now() - interval '6 hours' and now() + interval '10 minutes' or exists (select 1 from league_prediction_markets m where m.match_id = league_matches.id and m.status = 'open'))`))
    return { matches: rows as LiveSnapshot['matches'] }
  },
  ['league-live'],
  { revalidate: 10, tags: [LEAGUE_TAG] }
)

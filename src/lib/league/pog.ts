import { and, eq, inArray, sql } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { leagueGames, leagueMatches, leaguePlayerStats, leaguePlayers, leaguePogAwards, leaguePogVotes } from '@/db/schema/league'
import { LeagueError } from './http'
import { isStaff } from './types'
import { isUuid } from './validate'

export const POG_VOTE_HOURS = 24

export const pogDeadline = (finalizedAt: string | Date) => new Date(new Date(finalizedAt).getTime() + POG_VOTE_HOURS * 60 * 60 * 1000)

export interface PogCandidate {
  playerId: string
  votes: number
  isWinner: boolean
  kda: number
}
/** 표가 가장 많은 선수. 동률이면 이긴 팀, 그다음 KDA 가 높은 선수 */
export function pickPog(candidates: PogCandidate[]): PogCandidate | null {
  const voted = candidates.filter((item) => item.votes > 0)
  voted.sort((a, b) => b.votes - a.votes || Number(b.isWinner) - Number(a.isWinner) || b.kda - a.kda || a.playerId.localeCompare(b.playerId))
  return voted[0] ?? null
}

export const kdaRatio = (kills: number, deaths: number, assists: number) => (kills + assists) / Math.max(deaths, 1)

/** 마감 전까지 한 사람이 한 표를 갖는다. 다시 누르면 표를 옮긴다. */
export async function votePog(input: { matchId: string; voterId: string; playerId: unknown }, now = new Date(), db = getDb()) {
  const { playerId } = input
  if (!isUuid(playerId)) throw new LeagueError('선수를 골라 주세요.')
  const [match] = await db.select().from(leagueMatches).where(eq(leagueMatches.id, input.matchId)).limit(1)
  if (!match) throw new LeagueError('경기를 찾을 수 없습니다.', 404)
  if (match.status !== 'done' || !match.finalizedAt) throw new LeagueError('경기가 끝난 뒤에 투표할 수 있습니다.', 409)
  if (match.outcome) throw new LeagueError('몰수나 부전승으로 끝난 경기는 투표하지 않습니다.', 409)
  if (now >= pogDeadline(match.finalizedAt)) throw new LeagueError('투표가 끝났습니다.', 409)
  const [player] = await db.select({ teamId: leaguePlayers.teamId, role: leaguePlayers.role }).from(leaguePlayers).where(eq(leaguePlayers.id, playerId)).limit(1)
  if (!player || isStaff(player.role) || (player.teamId !== match.blueTeamId && player.teamId !== match.redTeamId)) throw new LeagueError('이 경기에 나온 팀의 선수가 아닙니다.')
  await db.insert(leaguePogVotes).values({ matchId: match.id, voterId: input.voterId, playerId })
    .onConflictDoUpdate({ target: [leaguePogVotes.matchId, leaguePogVotes.voterId], set: { playerId, updatedAt: now } })
}

/** 마감이 지난 경기의 POG 를 확정한다. 예약 작업이 없어 화면을 읽을 때 부른다. 여러 번 불러도 결과는 하나다. */
export async function awardClosedPogs(seasonId: string, now = new Date(), db = getDb()) {
  const pending = await db
    .select({ id: leagueMatches.id, winnerTeamId: leagueMatches.winnerTeamId })
    .from(leagueMatches)
    .leftJoin(leaguePogAwards, eq(leaguePogAwards.matchId, leagueMatches.id))
    .where(and(
      eq(leagueMatches.seasonId, seasonId), eq(leagueMatches.status, 'done'), sql`${leaguePogAwards.matchId} is null`,
      sql`${leagueMatches.finalizedAt} <= ${new Date(now.getTime() - POG_VOTE_HOURS * 60 * 60 * 1000).toISOString()}::timestamptz`,
      sql`exists (select 1 from league_pog_votes v where v.match_id = ${leagueMatches.id})`
    ))
  if (!pending.length) return
  const ids = pending.map((match) => match.id)
  const votes = await db.select({ matchId: leaguePogVotes.matchId, playerId: leaguePogVotes.playerId, teamId: leaguePlayers.teamId, count: sql<number>`count(*)::int` })
    .from(leaguePogVotes).innerJoin(leaguePlayers, eq(leaguePlayers.id, leaguePogVotes.playerId)).where(inArray(leaguePogVotes.matchId, ids))
    .groupBy(leaguePogVotes.matchId, leaguePogVotes.playerId, leaguePlayers.teamId)
  const stats = await db.select({
    matchId: leagueGames.matchId, playerId: leaguePlayerStats.playerId,
    kills: sql<number>`sum(${leaguePlayerStats.kills})::int`, deaths: sql<number>`sum(${leaguePlayerStats.deaths})::int`, assists: sql<number>`sum(${leaguePlayerStats.assists})::int`,
  }).from(leaguePlayerStats).innerJoin(leagueGames, eq(leagueGames.id, leaguePlayerStats.gameId)).where(inArray(leagueGames.matchId, ids)).groupBy(leagueGames.matchId, leaguePlayerStats.playerId)
  for (const match of pending) {
    const winner = pickPog(votes.filter((vote) => vote.matchId === match.id).map((vote) => {
      const line = stats.find((item) => item.matchId === match.id && item.playerId === vote.playerId)
      return { playerId: vote.playerId, votes: vote.count, isWinner: vote.teamId === match.winnerTeamId, kda: line ? kdaRatio(line.kills, line.deaths, line.assists) : 0 }
    }))
    if (winner) await db.insert(leaguePogAwards).values({ matchId: match.id, playerId: winner.playerId, votes: winner.votes }).onConflictDoNothing()
  }
}

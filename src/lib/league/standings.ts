import type { LeagueRules, MatchStage, MatchStatus, Tiebreaker } from './types'

export interface StandingsMatch {
  stage: MatchStage
  status: MatchStatus
  blueTeamId: string | null
  redTeamId: string | null
  winnerTeamId: string | null
  scoreBlue: number
  scoreRed: number
  games: Array<{ winnerTeamId: string | null; durationSec: number | null }>
}

export interface StandingRow {
  teamId: string
  /** 1부터. 동점이 풀리지 않은 팀끼리는 같은 순위 */
  rank: number
  played: number
  wins: number
  losses: number
  points: number
  setsWon: number
  setsLost: number
  setDiff: number
  /** 승률 0~1. 경기가 없으면 null */
  winRate: number | null
  avgDurationSec: number | null
  /** 양수는 연승, 음수는 연패 */
  streak: number
  /** 아직 순위를 가리지 못한 팀이 있음 */
  tied: boolean
  /** 이 팀의 순위를 가른 마지막 동점 기준 */
  decidedBy: Tiebreaker | null
}

type DecidedMatch = StandingsMatch & { blueTeamId: string; redTeamId: string; winnerTeamId: string }

function isDecided(match: StandingsMatch): match is DecidedMatch {
  return match.status === 'done' && Boolean(match.blueTeamId && match.redTeamId && match.winnerTeamId)
}

function tally(teamId: string, matches: DecidedMatch[], rules: LeagueRules) {
  let wins = 0
  let losses = 0
  let setsWon = 0
  let setsLost = 0
  let streak = 0
  const durations: number[] = []
  for (const match of matches) {
    const isBlue = match.blueTeamId === teamId
    if (!isBlue && match.redTeamId !== teamId) continue
    const won = match.winnerTeamId === teamId
    if (won) wins += 1
    else losses += 1
    streak = won ? Math.max(streak, 0) + 1 : Math.min(streak, 0) - 1
    setsWon += isBlue ? match.scoreBlue : match.scoreRed
    setsLost += isBlue ? match.scoreRed : match.scoreBlue
    for (const game of match.games) {
      if (game.winnerTeamId && game.durationSec) durations.push(game.durationSec)
    }
  }
  const played = wins + losses
  return {
    played,
    wins,
    losses,
    points: wins * rules.pointsWin + losses * rules.pointsLoss,
    setsWon,
    setsLost,
    setDiff: setsWon - setsLost,
    winRate: played ? wins / played : null,
    avgDurationSec: durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : null,
    streak,
  }
}

/**
 * 예선 순위표.
 *
 * 승점이 같으면 rules.tiebreakers 를 차례로 적용한다. 어떤 기준이 무리를 나누면,
 * 나뉜 무리마다 첫 기준부터 다시 본다(3팀 동률에서 1팀이 빠지면 남은 2팀의 승자승을 새로 본다).
 * 끝까지 못 가리면 같은 순위로 두고 tied 로 표시한다 — 대진은 자동으로 채우지 않는다.
 *
 * @param matches 치른 순서대로. 연승 계산에 쓴다.
 */
export function computeStandings(teamIds: string[], matches: StandingsMatch[], rules: LeagueRules): StandingRow[] {
  const decided = matches.filter((match) => match.stage === 'regular').filter(isDecided)
  const totals = new Map(teamIds.map((id) => [id, tally(id, decided, rules)]))
  const total = (id: string) => totals.get(id)!

  /** 기준값. 클수록 위. 이 무리에 적용할 수 없으면 null */
  function scoresFor(tiebreaker: Tiebreaker, group: string[]): number[] | null {
    if (tiebreaker === 'set_diff') return group.map((id) => total(id).setDiff)
    if (tiebreaker === 'head_to_head') {
      const between = decided.filter((m) => group.includes(m.blueTeamId) && group.includes(m.redTeamId))
      return group.map((id) => tally(id, between, rules).points)
    }
    if (tiebreaker === 'avg_duration') {
      // 시간이 기록되지 않은 팀이 있으면 비교하지 않는다
      const averages = group.map((id) => total(id).avgDurationSec)
      return averages.some((value) => value === null) ? null : averages.map((value) => -(value as number))
    }
    const order = group.map((id) => rules.manualOrder.indexOf(id))
    return order.some((index) => index < 0) ? null : order.map((index) => -index)
  }

  function split(group: string[], scores: number[]): string[][] {
    const values = Array.from(new Set(scores)).sort((a, b) => b - a)
    return values.map((value) => group.filter((_, index) => scores[index] === value))
  }

  const decidedBy = new Map<string, Tiebreaker>()
  function resolve(group: string[]): string[][] {
    if (group.length < 2) return [group]
    for (const tiebreaker of rules.tiebreakers) {
      const scores = scoresFor(tiebreaker, group)
      if (!scores) continue
      const parts = split(group, scores)
      if (parts.length > 1) {
        for (const id of group) decidedBy.set(id, tiebreaker)
        return parts.flatMap(resolve)
      }
    }
    return [group]
  }

  // 한 경기도 안 치렀으면 동점 기준을 적용할 것이 없다
  const groups = decided.length ? split(teamIds, teamIds.map((id) => total(id).points)).flatMap(resolve) : [teamIds]
  let rank = 1
  return groups.flatMap((group) => {
    const rows = group.map((teamId) => ({
      teamId,
      rank,
      ...total(teamId),
      tied: group.length > 1,
      decidedBy: decidedBy.get(teamId) ?? null,
    }))
    rank += group.length
    return rows
  })
}

export interface OverallRow {
  teamId: string
  rank: number
  leaguePoints: number
  eventWins: number
  eventPoints: number
  total: number
}

/** 이벤트 경기를 낮은 가중치로 더한 종합 순위. 플레이오프 대진에는 쓰지 않는다. */
export function computeOverall(standings: StandingRow[], matches: StandingsMatch[], rules: LeagueRules): OverallRow[] {
  const events = matches.filter((match) => match.stage === 'event').filter(isDecided)
  const rows = standings.map((row) => {
    const eventWins = events.filter((match) => match.winnerTeamId === row.teamId).length
    const eventPoints = eventWins * rules.eventPointsWin
    return { teamId: row.teamId, rank: 0, leaguePoints: row.points, eventWins, eventPoints, total: row.points + eventPoints }
  })
  rows.sort((a, b) => b.total - a.total)
  return rows.map((row) => ({ ...row, rank: 1 + rows.filter((other) => other.total > row.total).length }))
}

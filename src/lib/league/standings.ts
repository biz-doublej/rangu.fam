import type { LeagueRules, MatchStage, MatchStatus, Tiebreaker } from './types'

export interface StandingsMatch {
  stage: MatchStage
  status: MatchStatus
  blueTeamId: string | null
  redTeamId: string | null
  winnerTeamId: string | null
  scoreBlue: number
  scoreRed: number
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
  /** 양수는 연승, 음수는 연패 */
  streak: number
  /** 아직 순위를 가리지 못한 팀이 있음 */
  tied: boolean
  /** 승점이 같아 따로 순위를 가린 방법 */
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
  for (const match of matches) {
    const isBlue = match.blueTeamId === teamId
    if (!isBlue && match.redTeamId !== teamId) continue
    const won = match.winnerTeamId === teamId
    if (won) wins += 1
    else losses += 1
    streak = won ? Math.max(streak, 0) + 1 : Math.min(streak, 0) - 1
    setsWon += isBlue ? match.scoreBlue : match.scoreRed
    setsLost += isBlue ? match.scoreRed : match.scoreBlue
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
    streak,
  }
}

/**
 * 정규 리그 순위표(규정 제28·29조). 누적 승점만으로 순위를 정한다. 세트 득실은 보여 주기만 한다.
 *
 * 승점이 같은 팀이 둘이면 두 팀의 단판 순위 결정전(tiebreak) 결과로, 셋 이상이면 운영위가 정한
 * rules.manualOrder 로 가른다. 못 가리면 같은 순위로 두고 tied 로 표시한다.
 *
 * @param matches 치른 순서대로. 연승 계산에 쓴다.
 */
export function computeStandings(teamIds: string[], matches: StandingsMatch[], rules: LeagueRules): StandingRow[] {
  const decided = matches.filter(isDecided)
  const regular = decided.filter((match) => match.stage === 'regular')
  const totals = new Map(teamIds.map((id) => [id, tally(id, regular, rules)]))
  const points = (id: string) => totals.get(id)!.points

  /** 동률 무리를 순서대로 세운다. 아직 못 가리면 null */
  function breakTie(group: string[]): { order: string[]; by: Tiebreaker } | null {
    if (group.length === 2) {
      const played = decided.filter((match) => match.stage === 'tiebreak' && group.includes(match.blueTeamId) && group.includes(match.redTeamId))
      const winner = played[played.length - 1]?.winnerTeamId
      return winner ? { order: [winner, ...group.filter((id) => id !== winner)], by: 'tiebreak_match' } : null
    }
    if (group.some((id) => !rules.manualOrder.includes(id))) return null
    return { order: [...group].sort((a, b) => rules.manualOrder.indexOf(a) - rules.manualOrder.indexOf(b)), by: 'manual' }
  }

  const levels = Array.from(new Set(teamIds.map(points))).sort((a, b) => b - a)
  let rank = 1
  return levels.flatMap((level) => {
    const group = teamIds.filter((id) => points(id) === level)
    // 한 경기도 안 치렀으면 가릴 것이 없다
    const broken = group.length > 1 && regular.length ? breakTie(group) : null
    const rows = (broken?.order ?? group).map((teamId, index) => ({
      teamId,
      rank: broken ? rank + index : rank,
      ...totals.get(teamId)!,
      tied: group.length > 1 && !broken,
      decidedBy: broken?.by ?? null,
    }))
    rank += group.length
    return rows
  })
}

/** 승점이 같고 아직 순위를 가리지 못한 팀끼리 묶는다. */
export function tiedGroups(standings: StandingRow[]): string[][] {
  const ranks = Array.from(new Set(standings.filter((row) => row.tied).map((row) => row.rank)))
  return ranks.map((rank) => standings.filter((row) => row.rank === rank).map((row) => row.teamId))
}

export interface OverallRow {
  teamId: string
  rank: number
  leaguePoints: number
  eventWins: number
  eventPoints: number
  total: number
}

/** 이벤트 경기를 낮은 가중치로 더한 종합 순위. 파이널 라운드 대진에는 쓰지 않는다. */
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

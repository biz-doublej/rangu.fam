import type { MatchView } from './types'

/** 팀 상성·챔피언·선수 누적 기록. 이벤트 경기는 본 대회 기록에 섞지 않는다. */
export interface StatGame {
  matchId: string
  blueTeamId: string
  redTeamId: string
  draft: Array<{ side: 'blue' | 'red'; type: 'ban' | 'pick'; championKey: string }>
  stats: Array<{ playerId: string; kills: number; deaths: number; assists: number }>
}
export interface HeadToHead { opponentId: string; wins: number; losses: number; setsWon: number; setsLost: number }
export interface ChampionCount { championKey: string; count: number }

const NONE = 'None'

/** 끝난 본 대회 경기만. 부전승은 치르지 않은 경기라 뺀다. */
export const officialMatches = (matches: MatchView[]) => matches.filter((match) => match.status === 'done' && match.stage !== 'event' && match.outcome !== 'walkover')

export function headToHead(teamId: string, opponentIds: string[], matches: MatchView[]): HeadToHead[] {
  return opponentIds.map((opponentId) => {
    const row: HeadToHead = { opponentId, wins: 0, losses: 0, setsWon: 0, setsLost: 0 }
    for (const match of officialMatches(matches)) {
      const isBlue = match.blueTeamId === teamId && match.redTeamId === opponentId
      const isRed = match.redTeamId === teamId && match.blueTeamId === opponentId
      if (!isBlue && !isRed) continue
      if (match.winnerTeamId === teamId) row.wins += 1
      else row.losses += 1
      row.setsWon += isBlue ? match.scoreBlue : match.scoreRed
      row.setsLost += isBlue ? match.scoreRed : match.scoreBlue
    }
    return row
  })
}

/** 많이 나온 순서. 횟수가 같으면 영문 키 순서 */
function countChampions(keys: string[], limit: number): ChampionCount[] {
  const counts = new Map<string, number>()
  for (const key of keys) if (key !== NONE) counts.set(key, (counts.get(key) ?? 0) + 1)
  return Array.from(counts, ([championKey, count]) => ({ championKey, count })).sort((a, b) => b.count - a.count || a.championKey.localeCompare(b.championKey)).slice(0, limit)
}

/** 상대가 이 팀을 상대로 밴한 챔피언과 이 팀이 고른 챔피언 */
export function championStats(teamId: string, games: StatGame[], limit = 5) {
  const banned: string[] = []
  const picked: string[] = []
  for (const game of games) {
    const side = game.blueTeamId === teamId ? 'blue' : game.redTeamId === teamId ? 'red' : null
    if (!side) continue
    for (const action of game.draft) {
      if (action.type === 'ban' && action.side !== side) banned.push(action.championKey)
      if (action.type === 'pick' && action.side === side) picked.push(action.championKey)
    }
  }
  return { bannedAgainst: countChampions(banned, limit), picked: countChampions(picked, limit) }
}

export interface PlayerTotals { games: number; kills: number; deaths: number; assists: number; kda: number }
export function playerTotals(playerId: string, games: StatGame[]): PlayerTotals | null {
  const lines = games.flatMap((game) => game.stats.filter((line) => line.playerId === playerId))
  if (!lines.length) return null
  const sum = (key: 'kills' | 'deaths' | 'assists') => lines.reduce((total, line) => total + line[key], 0)
  const [kills, deaths, assists] = [sum('kills'), sum('deaths'), sum('assists')]
  return { games: lines.length, kills, deaths, assists, kda: (kills + assists) / Math.max(deaths, 1) }
}

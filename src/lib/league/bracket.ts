import type { StandingRow } from './standings'
import type { MatchStage, MatchStatus } from './types'

export interface BracketMatch {
  stage: MatchStage
  status: MatchStatus
  blueTeamId: string | null
  redTeamId: string | null
  winnerTeamId: string | null
}

export interface Pairing {
  blueTeamId: string | null
  redTeamId: string | null
}

export interface BracketPlan {
  /** 예선이 끝나고 순위가 모두 갈려 대진을 확정할 수 있음 */
  ready: boolean
  /** ready 가 아닌 이유 */
  blockedBy: 'regular_unfinished' | 'tie_unresolved' | null
  seeds: string[]
  /** 2위(블루) vs 3위(레드) */
  semi: Pairing
  /** 1위(블루) vs 플레이오프 승자(레드). 1위가 1세트 진영 선택권을 가진다 */
  final: Pairing
}

const EMPTY: Pairing = { blueTeamId: null, redTeamId: null }

/** 예선 순위와 플레이오프 결과로 플레이오프·결승 대진을 정한다. */
export function planBracket(standings: StandingRow[], matches: BracketMatch[]): BracketPlan {
  const regular = matches.filter((match) => match.stage === 'regular')
  const finished =
    regular.some((match) => match.status === 'done') &&
    regular.every((match) => match.status === 'done' || match.status === 'canceled')
  const blocked = (blockedBy: BracketPlan['blockedBy']): BracketPlan => ({
    ready: false, blockedBy, seeds: [], semi: EMPTY, final: EMPTY,
  })
  if (!finished || standings.length < 3) return blocked('regular_unfinished')
  if (standings.some((row) => row.tied)) return blocked('tie_unresolved')

  const seeds = [...standings].sort((a, b) => a.rank - b.rank).map((row) => row.teamId)
  const semi = { blueTeamId: seeds[1], redTeamId: seeds[2] }
  const semiMatch = matches.find((match) => match.stage === 'semi' && match.status === 'done')
  // 정정으로 2·3위가 바뀌었는데 예전 대진의 승자가 남아 있으면 쓰지 않는다
  const semiWinner =
    semiMatch?.winnerTeamId && [seeds[1], seeds[2]].includes(semiMatch.winnerTeamId) ? semiMatch.winnerTeamId : null
  return { ready: true, blockedBy: null, seeds, semi, final: { blueTeamId: seeds[0], redTeamId: semiWinner } }
}

/** 이기는 데 필요한 세트 수 */
export function setsToWin(bestOf: number): number {
  return Math.floor(bestOf / 2) + 1
}

export interface ScoreInput {
  blueTeamId: string
  redTeamId: string
  bestOf: number
  games: Array<{ winnerTeamId: string | null }>
}

/** 세트 결과로 경기 스코어를 낸다. 세트마다 진영이 바뀔 수 있어 팀 id 로 센다. */
export function matchScore({ blueTeamId, redTeamId, bestOf, games }: ScoreInput) {
  const scoreBlue = games.filter((game) => game.winnerTeamId === blueTeamId).length
  const scoreRed = games.filter((game) => game.winnerTeamId === redTeamId).length
  const need = setsToWin(bestOf)
  const winnerTeamId = scoreBlue === need && scoreRed < need ? blueTeamId : scoreRed === need && scoreBlue < need ? redTeamId : null
  return { scoreBlue, scoreRed, winnerTeamId }
}

import type { StandingRow } from './standings'
import type { MatchStage, MatchStatus } from './types'

export interface BracketMatch {
  stage: MatchStage
  round: number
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
  /** 진출팀이 모두 정해져 대진을 확정할 수 있음 */
  ready: boolean
  /** ready 가 아닌 이유 */
  blockedBy: 'regular_unfinished' | 'tie_unresolved' | 'committee' | null
  /** 파이널 라운드에 오르는 팀 수. 운영위가 정해야 하면 null */
  size: 2 | 4 | null
  /** 순위 순서의 진출팀 */
  seeds: string[]
  /** 준결승 1경기(1위 vs 3위), 2경기(2위 vs 4위). 2팀만 오르면 비어 있다 */
  semis: Pairing[]
  final: Pairing
}

const EMPTY: Pairing = { blueTeamId: null, redTeamId: null }

/** 참가팀 수로 정하는 파이널 라운드 진출팀 수(제30조). 9팀 이상은 운영위가 정한다. */
export function finalistCount(teamCount: number): 2 | 4 | null {
  if (teamCount > 8) return null
  return teamCount > 4 ? 4 : 2
}

/** 정규 리그 순위와 준결승 결과로 파이널 라운드 대진을 정한다(제30~32조). finalists 는 운영위가 따로 정한 진출팀이다. */
export function planBracket(standings: StandingRow[], matches: BracketMatch[], finalists: string[] = []): BracketPlan {
  const chosen = finalists.length === 2 || finalists.length === 4
  const size = chosen ? (finalists.length as 2 | 4) : finalistCount(standings.length)
  const blocked = (blockedBy: BracketPlan['blockedBy']): BracketPlan => ({
    ready: false, blockedBy, size, seeds: [], semis: size === 4 ? [EMPTY, EMPTY] : [], final: EMPTY,
  })
  let seeds = finalists
  if (!chosen) {
    const regular = matches.filter((match) => match.stage === 'regular')
    const finished =
      regular.some((match) => match.status === 'done') &&
      regular.every((match) => match.status === 'done' || match.status === 'canceled')
    if (!finished || standings.length < 2) return blocked('regular_unfinished')
    if (size === null) return blocked('committee')
    // 진출선 아래의 동률은 대진에 영향이 없다
    if (standings.some((row) => row.tied && row.rank <= size)) return blocked('tie_unresolved')
    seeds = [...standings].sort((a, b) => a.rank - b.rank).slice(0, size).map((row) => row.teamId)
  }
  if (seeds.length === 2) return { ready: true, blockedBy: null, size, seeds, semis: [], final: { blueTeamId: seeds[0], redTeamId: seeds[1] } }

  const semis = [{ blueTeamId: seeds[0], redTeamId: seeds[2] }, { blueTeamId: seeds[1], redTeamId: seeds[3] }]
  const winners = semis.map((pair, index) => {
    const winner = matches.find((match) => match.stage === 'semi' && match.round === index + 1 && match.status === 'done')?.winnerTeamId
    // 정정으로 진출팀이 바뀌었는데 예전 대진의 승자가 남아 있으면 쓰지 않는다
    return winner && [pair.blueTeamId, pair.redTeamId].includes(winner) ? winner : null
  })
  return { ready: true, blockedBy: null, size, seeds, semis, final: { blueTeamId: winners[0], redTeamId: winners[1] } }
}

export interface FinalPlacing {
  champion: string
  runnerUp: string | null
  /** 3위 결정전이 없어 준결승에서 진 두 팀이 공동 3위다(제33조) */
  third: string[]
}

/** 결승이 끝났으면 최종 순위 */
export function finalPlacing(matches: BracketMatch[]): FinalPlacing | null {
  const loser = (match: BracketMatch) => (match.winnerTeamId === match.blueTeamId ? match.redTeamId : match.blueTeamId)
  const final = matches.find((match) => match.stage === 'final' && match.status === 'done')
  if (!final?.winnerTeamId) return null
  const third = matches.filter((match) => match.stage === 'semi' && match.status === 'done').map(loser)
  return { champion: final.winnerTeamId, runnerUp: loser(final), third: third.filter((id): id is string => Boolean(id)) }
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

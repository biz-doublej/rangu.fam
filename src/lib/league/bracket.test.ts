import { describe, expect, it } from 'vitest'
import { matchScore, planBracket, setsToWin, type BracketMatch } from './bracket'
import { computeStandings, type StandingsMatch } from './standings'
import { DEFAULT_RULES } from './types'

const TEAMS = ['A', 'B', 'C']
const played = (winner: string, loser: string, durationSec: number | null = null): StandingsMatch => ({
  stage: 'regular', status: 'done', blueTeamId: winner, redTeamId: loser, winnerTeamId: winner, scoreBlue: 1, scoreRed: 0,
  games: [{ winnerTeamId: winner, durationSec }],
})
const plan = (matches: StandingsMatch[], extra: BracketMatch[] = []) =>
  planBracket(computeStandings(TEAMS, matches, DEFAULT_RULES), [...matches, ...extra])

const CLEAR = [played('A', 'B'), played('A', 'C'), played('B', 'C'), played('A', 'B'), played('A', 'C'), played('B', 'C')]

describe('planBracket', () => {
  it('예선이 남아 있으면 대진을 정하지 않는다', () => {
    expect(plan([])).toMatchObject({ ready: false, blockedBy: 'regular_unfinished' })
    expect(plan([...CLEAR.slice(0, 5), { ...CLEAR[5], status: 'scheduled', winnerTeamId: null }])).toMatchObject({
      ready: false, blockedBy: 'regular_unfinished', semi: { blueTeamId: null, redTeamId: null },
    })
  })

  it('예선이 끝나면 2위와 3위가 붙고 1위는 결승에서 기다린다', () => {
    expect(plan(CLEAR)).toEqual({
      ready: true, blockedBy: null, seeds: ['A', 'B', 'C'],
      semi: { blueTeamId: 'B', redTeamId: 'C' }, final: { blueTeamId: 'A', redTeamId: null },
    })
  })

  it('취소된 예선 경기는 끝난 것으로 본다', () => {
    expect(plan([...CLEAR.slice(0, 5), { ...CLEAR[5], status: 'canceled', winnerTeamId: null }]).ready).toBe(true)
  })

  it('플레이오프 승자가 결승에 오른다', () => {
    const semi: BracketMatch = { stage: 'semi', status: 'done', blueTeamId: 'B', redTeamId: 'C', winnerTeamId: 'C' }
    expect(plan(CLEAR, [semi]).final).toEqual({ blueTeamId: 'A', redTeamId: 'C' })
    expect(plan(CLEAR, [{ ...semi, status: 'live' }]).final.redTeamId).toBeNull()
  })

  it('정정 뒤 예전 대진의 승자가 1위라면 결승 상대로 쓰지 않는다', () => {
    const stale: BracketMatch = { stage: 'semi', status: 'done', blueTeamId: 'A', redTeamId: 'C', winnerTeamId: 'A' }
    expect(plan(CLEAR, [stale]).final.redTeamId).toBeNull()
  })

  it('3팀 전부 2승 2패: 시간으로 갈리면 확정, 못 가리면 운영진을 기다린다', () => {
    const cycle = (times: Array<number | null>) => [0, 1].flatMap(() => [played('A', 'B', times[0]), played('B', 'C', times[1]), played('C', 'A', times[2])])
    expect(plan(cycle([1200, 2400, 1800]))).toMatchObject({ ready: true, seeds: ['A', 'B', 'C'], semi: { blueTeamId: 'B', redTeamId: 'C' } })
    expect(plan(cycle([null, null, null]))).toMatchObject({ ready: false, blockedBy: 'tie_unresolved' })
  })
})

describe('matchScore', () => {
  const base = { blueTeamId: 'A', redTeamId: 'B' }
  const games = (...winners: Array<string | null>) => winners.map((winnerTeamId) => ({ winnerTeamId }))

  it('필요한 세트 수를 안다', () => {
    expect([1, 3, 5].map(setsToWin)).toEqual([1, 2, 3])
  })
  it('팀 기준으로 세트를 세고 승자를 정한다', () => {
    expect(matchScore({ ...base, bestOf: 1, games: games('B') })).toEqual({ scoreBlue: 0, scoreRed: 1, winnerTeamId: 'B' })
    expect(matchScore({ ...base, bestOf: 3, games: games('A', 'B', 'A') })).toEqual({ scoreBlue: 2, scoreRed: 1, winnerTeamId: 'A' })
  })
  it('승부가 안 났거나 세트가 넘치면 승자가 없다', () => {
    expect(matchScore({ ...base, bestOf: 3, games: games('A', null) }).winnerTeamId).toBeNull()
    expect(matchScore({ ...base, bestOf: 3, games: games('A', 'A', 'A') }).winnerTeamId).toBeNull()
  })
})

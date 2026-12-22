import { describe, expect, it } from 'vitest'
import { computeOverall, computeStandings, tiedGroups, type StandingsMatch } from './standings'
import { DEFAULT_RULES, withDefaultRules } from './types'

const TEAMS = ['A', 'B', 'C']

function match(winner: string, loser: string, extra: Partial<StandingsMatch> = {}): StandingsMatch {
  return { stage: 'regular', status: 'done', blueTeamId: winner, redTeamId: loser, winnerTeamId: winner, scoreBlue: 2, scoreRed: 0, ...extra }
}
const order = (rows: Array<{ teamId: string; rank: number }>) => rows.map((row) => `${row.rank}${row.teamId}`).join(' ')

describe('computeStandings', () => {
  it('경기가 없으면 모두 같은 순위로 둔다', () => {
    const rows = computeStandings(TEAMS, [], { ...DEFAULT_RULES, manualOrder: ['C', 'B', 'A'] })
    expect(order(rows)).toBe('1A 1B 1C')
    expect(rows.every((row) => row.tied && row.winRate === null && row.points === 0)).toBe(true)
  })

  it('승 2점, 패 0점으로 승점을 낸다', () => {
    const rows = computeStandings(TEAMS, [
      match('A', 'B'), match('A', 'C'), match('B', 'C'), match('A', 'B'), match('A', 'C'), match('B', 'C'),
    ], DEFAULT_RULES)
    expect(order(rows)).toBe('1A 2B 3C')
    expect(rows.map((row) => row.points)).toEqual([8, 4, 0])
    expect(rows[0]).toMatchObject({ played: 4, wins: 4, losses: 0, streak: 4, winRate: 1, tied: false })
    expect(rows[2].streak).toBe(-4)
  })

  it('레드로 이긴 경기도 세트 득실을 제대로 센다', () => {
    const rows = computeStandings(TEAMS, [match('A', 'B', { blueTeamId: 'B', redTeamId: 'A', scoreBlue: 1, scoreRed: 2 })], DEFAULT_RULES)
    expect(rows.find((row) => row.teamId === 'A')).toMatchObject({ setsWon: 2, setsLost: 1, setDiff: 1 })
    expect(rows.find((row) => row.teamId === 'B')).toMatchObject({ setsWon: 1, setsLost: 2, setDiff: -1 })
  })

  describe('두 팀 동률', () => {
    // A·B 가 한 번씩 이겨 4점으로 같다. 세트 득실은 A 가 앞선다
    const even = [match('A', 'B'), match('B', 'A', { scoreRed: 1 }), match('A', 'C'), match('B', 'C')]

    it('세트 득실로 가르지 않고 순위 결정전을 기다린다', () => {
      const rows = computeStandings(TEAMS, even, { ...DEFAULT_RULES, manualOrder: ['A', 'B', 'C'] })
      expect(order(rows)).toBe('1A 1B 3C')
      expect(tiedGroups(rows)).toEqual([['A', 'B']])
    })
    it('순위 결정전에서 이긴 팀이 앞서고 승점과 전적은 그대로다', () => {
      const rows = computeStandings(TEAMS, [...even, match('B', 'A', { stage: 'tiebreak', scoreBlue: 1 })], DEFAULT_RULES)
      expect(order(rows)).toBe('1B 2A 3C')
      expect(rows[0]).toMatchObject({ points: 4, played: 3, decidedBy: 'tiebreak_match', tied: false })
      expect(rows[2].decidedBy).toBeNull()
    })
    it('다른 팀과 치른 순위 결정전은 쓰지 않는다', () => {
      const rows = computeStandings(TEAMS, [...even, match('B', 'C', { stage: 'tiebreak' })], DEFAULT_RULES)
      expect(order(rows)).toBe('1A 1B 3C')
    })
  })

  describe('세 팀 이상 동률', () => {
    const cycle = [match('A', 'B'), match('B', 'C'), match('C', 'A')]

    it('운영위가 정할 때까지 같은 순위로 둔다', () => {
      const rows = computeStandings(TEAMS, [...cycle, match('A', 'B', { stage: 'tiebreak' })], DEFAULT_RULES)
      expect(order(rows)).toBe('1A 1B 1C')
      expect(tiedGroups(rows)).toEqual([['A', 'B', 'C']])
    })
    it('운영위가 정한 순서를 따른다', () => {
      const rows = computeStandings(TEAMS, cycle, withDefaultRules({ manualOrder: ['C', 'A', 'B'] }))
      expect(order(rows)).toBe('1C 2A 3B')
      expect(rows.every((row) => row.decidedBy === 'manual' && !row.tied)).toBe(true)
    })
    it('순서에 빠진 팀이 있으면 정하지 않은 것으로 본다', () => {
      expect(order(computeStandings(TEAMS, cycle, withDefaultRules({ manualOrder: ['C', 'A'] })))).toBe('1A 1B 1C')
    })
  })

  it('정규 리그가 아니거나 끝나지 않은 경기는 세지 않는다', () => {
    const rows = computeStandings(TEAMS, [
      match('A', 'B', { stage: 'event' }), match('A', 'B', { status: 'live' }), match('A', 'B', { status: 'canceled' }), match('A', 'B', { stage: 'final' }), match('A', 'B', { stage: 'tiebreak' }),
    ], DEFAULT_RULES)
    expect(rows.every((row) => row.played === 0)).toBe(true)
  })
})

describe('computeOverall', () => {
  it('이벤트 승리를 낮은 점수로 더하고 정규 리그 순위는 바꾸지 않는다', () => {
    const matches = [match('A', 'B'), match('B', 'C', { stage: 'event' }), match('C', 'A', { stage: 'event' }), match('C', 'B', { stage: 'event' })]
    const standings = computeStandings(TEAMS, matches, DEFAULT_RULES)
    expect(standings[0].points).toBe(2)
    expect(computeOverall(standings, matches, DEFAULT_RULES).map((row) => [row.teamId, row.rank, row.total])).toEqual([['A', 1, 2], ['C', 1, 2], ['B', 3, 1]])
  })
})

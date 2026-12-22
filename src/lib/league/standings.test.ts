import { describe, expect, it } from 'vitest'
import { computeOverall, computeStandings, type StandingsMatch } from './standings'
import { DEFAULT_RULES, withDefaultRules } from './types'

const TEAMS = ['A', 'B', 'C']

function match(winner: string, loser: string, extra: Partial<StandingsMatch> & { minutes?: number } = {}): StandingsMatch {
  const { minutes, ...rest } = extra
  return {
    stage: 'regular', status: 'done', blueTeamId: winner, redTeamId: loser, winnerTeamId: winner, scoreBlue: 1, scoreRed: 0,
    games: [{ winnerTeamId: winner, durationSec: minutes ? minutes * 60 : null }],
    ...rest,
  }
}
const order = (rows: Array<{ teamId: string; rank: number }>) => rows.map((row) => `${row.rank}${row.teamId}`).join(' ')

describe('computeStandings', () => {
  it('경기가 없으면 모두 같은 순위로 둔다', () => {
    const rows = computeStandings(TEAMS, [], { ...DEFAULT_RULES, manualOrder: ['C', 'B', 'A'] })
    expect(order(rows)).toBe('1A 1B 1C')
    expect(rows.every((row) => row.tied && row.winRate === null && row.points === 0)).toBe(true)
  })

  it('승 3점, 패 0점으로 승점을 낸다', () => {
    const rows = computeStandings(TEAMS, [
      match('A', 'B'), match('A', 'C'), match('B', 'C'), match('A', 'B'), match('A', 'C'), match('B', 'C'),
    ], DEFAULT_RULES)
    expect(order(rows)).toBe('1A 2B 3C')
    expect(rows.map((row) => row.points)).toEqual([12, 6, 0])
    expect(rows[0]).toMatchObject({ played: 4, wins: 4, losses: 0, streak: 4, winRate: 1, tied: false })
    expect(rows[2].streak).toBe(-4)
  })

  it('레드로 이긴 경기도 세트 득실을 제대로 센다', () => {
    const rows = computeStandings(TEAMS, [
      match('A', 'B', { blueTeamId: 'B', redTeamId: 'A', scoreBlue: 1, scoreRed: 2 }),
    ], DEFAULT_RULES)
    expect(rows.find((row) => row.teamId === 'A')).toMatchObject({ setsWon: 2, setsLost: 1, setDiff: 1 })
    expect(rows.find((row) => row.teamId === 'B')).toMatchObject({ setsWon: 1, setsLost: 2, setDiff: -1 })
  })

  it('승점이 같으면 세트 득실로 가른다', () => {
    const rows = computeStandings(TEAMS, [
      match('A', 'C', { scoreBlue: 2, scoreRed: 1 }), match('B', 'C', { scoreBlue: 2, scoreRed: 0 }),
    ], DEFAULT_RULES)
    expect(order(rows)).toBe('1B 2A 3C')
    expect(rows[0].decidedBy).toBe('set_diff')
  })

  it('세트 득실도 같으면 승자승으로 가른다', () => {
    // A·B 가 1승 1패, 득실 0. 맞대결은 B 승
    const rows = computeStandings(['A', 'B', 'C', 'D'], [match('A', 'C'), match('B', 'A'), match('D', 'B')], DEFAULT_RULES)
    expect(rows.map((row) => row.teamId)).toEqual(['D', 'B', 'A', 'C'])
    expect(rows[1].decidedBy).toBe('head_to_head')
  })

  describe('3팀 전부 2승 2패', () => {
    // A>B, B>C, C>A 를 두 번씩: 승점·세트 득실·승자승이 모두 같다
    const cycle = (minutes: Array<number | undefined>) => [
      match('A', 'B', { minutes: minutes[0] }), match('B', 'C', { minutes: minutes[1] }), match('C', 'A', { minutes: minutes[2] }),
      match('A', 'B', { minutes: minutes[0] }), match('B', 'C', { minutes: minutes[1] }), match('C', 'A', { minutes: minutes[2] }),
    ]

    it('평균 경기 시간이 짧은 팀이 앞선다', () => {
      // 평균: A (20+30)/2=25, B (20+40)/2=30, C (40+30)/2=35
      const rows = computeStandings(TEAMS, cycle([20, 40, 30]), DEFAULT_RULES)
      expect(rows.map((row) => `${row.wins}-${row.losses}`)).toEqual(['2-2', '2-2', '2-2'])
      expect(order(rows)).toBe('1A 2B 3C')
      expect(rows.every((row) => row.decidedBy === 'avg_duration' && !row.tied)).toBe(true)
    })

    it('시간 기록이 없으면 동률로 남긴다', () => {
      const rows = computeStandings(TEAMS, cycle([undefined, undefined, undefined]), DEFAULT_RULES)
      expect(order(rows)).toBe('1A 1B 1C')
      expect(rows.every((row) => row.tied && row.decidedBy === null)).toBe(true)
    })

    it('운영진이 순서를 정하면 그대로 따른다', () => {
      const rules = withDefaultRules({ manualOrder: ['C', 'A', 'B'] })
      const rows = computeStandings(TEAMS, cycle([25, 25, 25]), rules)
      expect(order(rows)).toBe('1C 2A 3B')
      expect(rows[0].decidedBy).toBe('manual')
    })

    it('서로 1승 1패씩 나눠도 같은 규칙을 쓴다', () => {
      const split = [
        match('A', 'B', { minutes: 20 }), match('B', 'A', { minutes: 20 }), match('B', 'C', { minutes: 30 }),
        match('C', 'B', { minutes: 30 }), match('A', 'C', { minutes: 40 }), match('C', 'A', { minutes: 40 }),
      ]
      // 평균: A 30, B 25, C 35
      expect(order(computeStandings(TEAMS, split, DEFAULT_RULES))).toBe('1B 2A 3C')
    })
  })

  it('한 팀이 빠지면 남은 두 팀은 첫 기준부터 다시 본다', () => {
    // 규칙이 시간→승자승이면, C 가 시간으로 빠진 뒤 시간이 같은 A·B 는 맞대결로 가른다
    const rules = withDefaultRules({ tiebreakers: ['avg_duration', 'head_to_head'] })
    const rows = computeStandings(['A', 'B', 'C', 'D', 'E'], [
      match('A', 'B', { minutes: 30 }), match('B', 'D', { minutes: 30 }), match('E', 'A', { minutes: 30 }),
      match('C', 'D', { minutes: 20 }), match('E', 'C', { minutes: 20 }),
    ], rules)
    expect(rows.slice(1, 4).map((row) => row.teamId)).toEqual(['C', 'A', 'B'])
  })

  it('예선이 아니거나 끝나지 않은 경기는 세지 않는다', () => {
    const rows = computeStandings(TEAMS, [
      match('A', 'B', { stage: 'event' }), match('A', 'B', { status: 'live' }), match('A', 'B', { status: 'canceled' }), match('A', 'B', { stage: 'final' }),
    ], DEFAULT_RULES)
    expect(rows.every((row) => row.played === 0)).toBe(true)
  })
})

describe('computeOverall', () => {
  it('이벤트 승리를 낮은 점수로 더하고 예선 순위는 바꾸지 않는다', () => {
    const matches = [match('A', 'B'), match('B', 'C', { stage: 'event' }), match('C', 'A', { stage: 'event' }), match('C', 'B', { stage: 'event' })]
    const standings = computeStandings(TEAMS, matches, DEFAULT_RULES)
    expect(standings[0].points).toBe(3)
    expect(computeOverall(standings, matches, DEFAULT_RULES).map((row) => [row.teamId, row.rank, row.total])).toEqual([['A', 1, 3], ['C', 2, 2], ['B', 3, 1]])
  })
})

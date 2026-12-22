import { describe, expect, it } from 'vitest'
import { cupDates, drawSchedule, firstMatchAt, isRosterLocked } from './schedule'

describe('cupDates', () => {
  it('첫 경기 날짜에서 규정 기한을 센다', () => {
    expect(cupDates('2027-02-20T11:00:00Z')).toEqual({ firstMatch: '2027-02-20', notice: '2027-01-11', apply: '2027-01-20', applyExtended: '2027-02-03', roster: '2027-02-06' })
  })
  it('날짜는 한국 시간으로 보고, 전달에 없는 날은 말일로 센다', () => {
    expect(cupDates('2027-03-30T15:00:00Z')).toMatchObject({ firstMatch: '2027-03-31', apply: '2027-02-28' })
    expect(cupDates('2027-01-15T10:00:00Z').apply).toBe('2026-12-15')
  })
  it('명단은 확정일 자정이 지나야 잠긴다', () => {
    const first = new Date('2027-02-20T11:00:00Z')
    expect(isRosterLocked(first, new Date('2027-02-06T14:59:00Z'))).toBe(false)
    expect(isRosterLocked(first, new Date('2027-02-06T15:00:00Z'))).toBe(true)
    expect(isRosterLocked(null)).toBe(false)
  })
  it('첫 경기는 취소되지 않은 정규 리그 경기 중 가장 이른 것이다', () => {
    const at = (scheduledAt: string | null, stage = 'regular', status = 'scheduled') => ({ stage, status, scheduledAt })
    const matches = [at('2027-02-21T00:00:00Z'), at('2027-02-20T00:00:00Z'), at('2027-02-01T00:00:00Z', 'event'), at('2027-02-02T00:00:00Z', 'regular', 'canceled'), at(null)]
    expect(firstMatchAt({ startsAt: '2027-02-10T00:00:00Z' }, matches)?.toISOString()).toBe('2027-02-20T00:00:00.000Z')
    expect(firstMatchAt({ startsAt: '2027-02-10T00:00:00Z' }, [])?.toISOString()).toBe('2027-02-10T00:00:00.000Z')
    expect(firstMatchAt({ startsAt: null }, [])).toBeNull()
  })
})

describe('drawSchedule', () => {
  it.each([2, 3, 4, 5, 8, 9])('%i팀이 진영을 바꿔 서로 두 번씩 붙는다', (count) => {
    const teams = Array.from({ length: count }, (_, index) => `t${index}`)
    const pairs = drawSchedule(teams, (max) => Math.floor(Math.random() * max))
    expect(pairs).toHaveLength(count * (count - 1))
    expect(new Set(pairs.map((pair) => `${pair.blueTeamId}>${pair.redTeamId}`)).size).toBe(pairs.length)
    expect(pairs.every((pair) => pair.blueTeamId !== pair.redTeamId)).toBe(true)
    // 한 라운드에 같은 팀이 두 번 나오지 않는다
    const perRound = Math.floor(count / 2)
    for (let index = 0; index < pairs.length; index += perRound) {
      expect(new Set(pairs.slice(index, index + perRound).flatMap((pair) => [pair.blueTeamId, pair.redTeamId])).size).toBe(perRound * 2)
    }
  })
  it('추첨 값에 따라 순서가 달라진다', () => {
    const teams = ['a', 'b', 'c', 'd']
    expect(drawSchedule(teams, () => 0)).not.toEqual(drawSchedule(teams, (max) => max - 1))
  })
})

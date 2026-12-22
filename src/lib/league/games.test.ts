import { describe, expect, it } from 'vitest'
import { DRAFT_STEPS } from './draft'
import { parseGame } from './games'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const teams = { blueTeamId: A, redTeamId: B }
const parse = (extra: Record<string, unknown> = {}) => parseGame({ blueTeamId: B, ...extra }, teams)

describe('드래프트 순서', () => {
  it('양 팀이 5밴 5픽씩 스무 칸을 번갈아 고른다', () => {
    expect(DRAFT_STEPS).toHaveLength(20)
    for (const side of ['blue', 'red']) for (const type of ['ban', 'pick']) expect(DRAFT_STEPS.filter((step) => step.side === side && step.type === type)).toHaveLength(5)
    expect(DRAFT_STEPS.slice(6, 9).map((step) => step.side)).toEqual(['blue', 'red', 'red'])
  })
})

describe('parseGame', () => {
  it('빈 칸은 0 이나 null 로 채운다', () => {
    expect(parse({ blueKills: '', winnerTeamId: '' })).toMatchObject({ blueTeamId: B, winnerTeamId: null, durationSec: null, blueKills: 0, goldTimeline: null, draft: [], stats: [] })
  })
  it('다른 팀·겹친 챔피언·겹친 순서·빈 픽을 거절한다', () => {
    expect(() => parse({ winnerTeamId: 'c' })).toThrow('이긴 팀')
    expect(() => parse({ blueTeamId: 'c' })).toThrow('블루 진영')
    expect(() => parse({ draft: [{ order: 1, championKey: 'Ahri' }, { order: 7, championKey: 'Ahri' }] })).toThrow('두 번')
    expect(() => parse({ draft: [{ order: 1, championKey: 'Ahri' }, { order: 1, championKey: 'Jax' }] })).toThrow('순서가 겹칩니다')
    expect(() => parse({ draft: [{ order: 7, championKey: 'None' }] })).toThrow('픽은')
    expect(() => parse({ draft: [{ order: 1, championKey: '../x' }] })).toThrow('챔피언')
  })
  it('밴을 여러 번 건너뛸 수 있다', () => {
    expect(parse({ draft: [{ order: 1, championKey: 'None' }, { order: 2, championKey: 'None' }] }).draft).toHaveLength(2)
  })
  it('기록 범위와 중복 선수를 확인한다', () => {
    const line = { playerId: A, championKey: 'Ahri', kills: '3' }
    expect(parse({ stats: [line] }).stats[0]).toMatchObject({ kills: 3, deaths: 0 })
    expect(() => parse({ stats: [line, line] })).toThrow('같은 선수')
    expect(() => parse({ stats: [{ ...line, kills: -1 }] })).toThrow('킬')
    expect(() => parse({ objectives: { blue: { dragons: ['x'] } } })).toThrow('용 종류')
    expect(() => parse({ screenshotUrl: 'javascript:alert(1)' })).toThrow('http')
  })
  it('골드 차이를 시각순으로 정렬한다', () => {
    expect(parse({ goldTimeline: [{ min: 10, diff: 5 }, { min: 5, diff: -5 }] }).goldTimeline).toEqual([{ min: 5, diff: -5 }, { min: 10, diff: 5 }])
  })
})

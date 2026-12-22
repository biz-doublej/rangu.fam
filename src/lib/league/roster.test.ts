import { describe, expect, it } from 'vitest'
import { rosterConflict, rosterGaps, teamLead, type RosterEntry } from './roster'

let serial = 0
const entry = (extra: Partial<RosterEntry> = {}): RosterEntry => ({ teamId: 'A', nickname: `p${(serial += 1)}`, role: 'MID', isCaptain: false, isMember: false, isActive: true, ...extra })
const starters = () => (['TOP', 'JGL', 'MID', 'ADC', 'SUP'] as const).map((role) => entry({ role }))

describe('rosterConflict', () => {
  it('주전 5명, 후보 2명까지 받고 감독·코치는 세지 않는다', () => {
    const team = [...starters(), entry({ role: 'SUB' })]
    expect(rosterConflict(entry({ role: 'SUB' }), team)).toBeNull()
    expect(rosterConflict(entry(), team)).toContain('주전 선수는 5명')
    const full = [...team, entry({ role: 'SUB' })]
    expect(rosterConflict(entry({ role: 'SUB' }), full)).toContain('후보 선수는 2명')
    expect(rosterConflict(entry({ role: 'COACH' }), full)).toBeNull()
    expect(rosterConflict(entry({ teamId: 'B' }), full)).toBeNull()
  })
  it('명단에서 빠진 사람의 자리는 다시 쓸 수 있다', () => {
    const [first, ...rest] = starters()
    expect(rosterConflict(entry(), [{ ...first, isActive: false }, ...rest])).toBeNull()
  })
  it('다른 팀이나 감독·코치로도 같은 사람을 두 번 등록하지 못한다', () => {
    const faker = entry({ nickname: '페이커', riotGameName: 'Hide on bush', riotTagLine: 'KR1' })
    expect(rosterConflict(entry({ teamId: 'B', nickname: '페이 커' }), [faker])).toContain('이미 등록된 사람')
    expect(rosterConflict(entry({ teamId: 'B', role: 'COACH', riotGameName: 'hideonbush', riotTagLine: 'kr1' }), [faker])).toContain('이미 등록된 사람')
    expect(rosterConflict(entry({ teamId: 'B', riotGameName: 'Hide on bush', riotTagLine: 'KR2' }), [faker])).toBeNull()
  })
  it('감독은 한 명이고, 감독·코치는 주장이 될 수 없다', () => {
    expect(rosterConflict(entry({ role: 'HEAD' }), [entry({ role: 'HEAD' })])).toContain('감독은 한 명')
    expect(rosterConflict(entry({ role: 'COACH', isCaptain: true }), [])).toContain('주장이 될 수 없습니다')
  })
  it('주장은 후임을 정한 뒤에 뺄 수 있다', () => {
    expect(rosterConflict(entry({ isCaptain: true, isActive: false }), [])).toContain('후임 주장')
  })
})

describe('rosterGaps·teamLead', () => {
  it('모자란 참가 요건을 알려 준다', () => {
    expect(rosterGaps([])).toHaveLength(3)
    const [first, ...rest] = starters()
    expect(rosterGaps([{ ...first, isCaptain: true, isMember: true }, ...rest])).toEqual([])
    expect(rosterGaps([...rest, entry({ role: 'SUB', isCaptain: true }), entry({ role: 'COACH', isMember: true })])).toEqual(['주전 선수가 1명 모자랍니다.'])
  })
  it('최종 책임자는 감독, 코치, 주장 순서다', () => {
    const captain = entry({ isCaptain: true })
    const coach = entry({ role: 'COACH' })
    const head = entry({ role: 'HEAD' })
    expect(teamLead([captain, coach, head])).toBe(head)
    expect(teamLead([captain, coach])).toBe(coach)
    expect(teamLead([captain, { ...head, isActive: false }])).toBe(captain)
    expect(teamLead([])).toBeNull()
  })
})

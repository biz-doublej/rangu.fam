import { describe, expect, it } from 'vitest'
import { kstDay, parseKst, toKstInput } from './time'
import { clipProvider, parseResource } from './validate'

const ID = '11111111-1111-4111-8111-111111111111'

describe('parseResource', () => {
  it('아는 항목만 통과시킨다', () => {
    expect(parseResource('players', { teamId: ID, nickname: ' 닉 ', role: 'MID', puuid: 'x', seasonId: ID }, false)).toEqual({ teamId: ID, nickname: '닉', role: 'MID' })
  })
  it('만들 때는 필수 항목을 요구하고 고칠 때는 보낸 것만 본다', () => {
    expect(() => parseResource('teams', { name: '팀' }, false)).toThrow('팀 주소')
    expect(parseResource('teams', { motto: '' }, true)).toEqual({ motto: null })
    expect(() => parseResource('teams', { nope: 1 }, true)).toThrow('바꿀 내용')
  })
  it('스크립트 주소와 잘못된 색을 막는다', () => {
    expect(() => parseResource('matches', { streamUrl: 'javascript:alert(1)' }, true)).toThrow('http(s)')
    expect(() => parseResource('teams', { emblemUrl: 'data:text/html,x' }, true)).toThrow('http(s)')
    expect(() => parseResource('teams', { color: 'red' }, true)).toThrow('#RRGGBB')
    expect(parseResource('teams', { emblemUrl: '/api/images/serve/wiki_a.png' }, true)).toEqual({ emblemUrl: '/api/images/serve/wiki_a.png' })
  })
  it('경기를 끝난 상태로 직접 바꾸지 못한다', () => {
    expect(() => parseResource('matches', { status: 'done' }, true)).toThrow('경기 상태')
  })
  it('경기 일시를 한국 시간으로 읽는다', () => {
    expect(parseResource('matches', { scheduledAt: '2027-01-02T20:00' }, true).scheduledAt.toISOString()).toBe('2027-01-02T11:00:00.000Z')
  })
  it('규칙의 빈 값은 기본값으로 채우고 잘못된 값은 막는다', () => {
    expect(parseResource('seasons', { rules: { pointsWin: 3 } }, true).rules).toMatchObject({ pointsWin: 3, bestOf: { regular: 3, final: 5 }, points: { signup: 1000 } })
    expect(() => parseResource('seasons', { rules: { bestOf: { regular: 2 } } }, true)).toThrow('정규 리그 경기 방식')
    expect(() => parseResource('seasons', { rules: { manualOrder: [ID, ID] } }, true)).toThrow('같은 팀이 두 번')
    expect(() => parseResource('seasons', { rules: { finalists: [ID] } }, true)).toThrow('2팀 또는 4팀')
  })
})

describe('KST 시각', () => {
  it('하루의 경계는 한국 자정이다', () => {
    expect(kstDay('2026-12-31T14:59:59Z')).toBe('2026-12-31')
    expect(kstDay('2026-12-31T15:00:00Z')).toBe('2027-01-01')
  })
  it('입력 칸과 왕복한다', () => {
    expect(toKstInput(parseKst('2027-01-02T20:05'))).toBe('2027-01-02T20:05')
    expect(parseKst('내일')).toBeNull()
  })
})

describe('clipProvider', () => {
  it('지원하는 서비스만 알아본다', () => {
    expect(clipProvider('https://youtu.be/abc')).toBe('youtube')
    expect(clipProvider('https://chzzk.naver.com/clips/abc')).toBe('chzzk')
    expect(clipProvider('https://vod.sooplive.co.kr/player/1')).toBe('soop')
    expect(clipProvider('https://youtube.com.evil.test/x')).toBeNull()
  })
})

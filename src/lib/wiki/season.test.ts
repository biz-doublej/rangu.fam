import { describe, expect, it } from 'vitest'
import { isSnowOn, isSnowPath, isSnowSeason, normalizeSnowMode, resolveSnowPreference } from './season'

/** KST 시각으로 Date 를 만든다. */
const kst = (text: string) => new Date(`${text}+09:00`)

describe('isSnowSeason', () => {
  it('is on from 1 January to 30 January in Korean time', () => {
    expect(isSnowSeason(kst('2027-01-01T00:00:00'))).toBe(true)
    expect(isSnowSeason(kst('2027-01-15T12:00:00'))).toBe(true)
    expect(isSnowSeason(kst('2027-01-30T23:59:59'))).toBe(true)
  })

  it('is off outside the period', () => {
    expect(isSnowSeason(kst('2026-12-31T23:59:59'))).toBe(false)
    expect(isSnowSeason(kst('2027-01-31T00:00:00'))).toBe(false)
    expect(isSnowSeason(kst('2027-07-01T12:00:00'))).toBe(false)
  })

  it('judges the date in Korean time, not in UTC', () => {
    // UTC 로는 아직 12월 31일 오후 3시지만 한국은 1월 1일 0시
    expect(isSnowSeason(new Date('2026-12-31T15:00:00Z'))).toBe(true)
    expect(isSnowSeason(new Date('2026-12-31T14:59:59Z'))).toBe(false)
  })

  it('supports a period that crosses the new year', () => {
    const season = { from: [12, 20], to: [1, 10] } as const
    expect(isSnowSeason(kst('2026-12-25T09:00:00'), season)).toBe(true)
    expect(isSnowSeason(kst('2027-01-10T09:00:00'), season)).toBe(true)
    expect(isSnowSeason(kst('2027-01-11T09:00:00'), season)).toBe(false)
    expect(isSnowSeason(kst('2026-12-19T09:00:00'), season)).toBe(false)
  })
})

describe('isSnowOn', () => {
  const inSeason = kst('2027-01-05T10:00:00')
  const offSeason = kst('2027-05-05T10:00:00')

  it('follows the period when the staff have not chosen', () => {
    expect(isSnowOn('auto', inSeason)).toBe(true)
    expect(isSnowOn('auto', offSeason)).toBe(false)
  })

  it('lets the staff force it on or off', () => {
    expect(isSnowOn('on', offSeason)).toBe(true)
    expect(isSnowOn('off', inSeason)).toBe(false)
  })
})

describe('normalizeSnowMode', () => {
  it('falls back to auto for anything unknown', () => {
    expect(normalizeSnowMode('on')).toBe('on')
    expect(normalizeSnowMode('off')).toBe('off')
    expect(normalizeSnowMode('auto')).toBe('auto')
    expect(normalizeSnowMode(undefined)).toBe('auto')
    expect(normalizeSnowMode('snow')).toBe('auto')
  })
})

describe('resolveSnowPreference', () => {
  it('keeps what the reader chose', () => {
    expect(resolveSnowPreference('off', false)).toBe(false)
    expect(resolveSnowPreference('on', true)).toBe(true)
  })

  it('defaults to on, but off for readers who asked for less motion', () => {
    expect(resolveSnowPreference(undefined, false)).toBe(true)
    expect(resolveSnowPreference(undefined, true)).toBe(false)
  })
})

describe('isSnowPath', () => {
  it('snows on the main page and on documents, on both hosts', () => {
    expect(isSnowPath('/wiki')).toBe(true)
    expect(isSnowPath('/wiki/랑구팸')).toBe(true)
    expect(isSnowPath('/')).toBe(true)
    expect(isSnowPath('/랑구팸')).toBe(true)
    expect(isSnowPath('/wiki/recent')).toBe(true)
  })

  it('stays out of the game centre and the sign-in screens', () => {
    expect(isSnowPath('/wiki/game')).toBe(false)
    expect(isSnowPath('/wiki/game/tetris')).toBe(false)
    expect(isSnowPath('/game/room/ABCD')).toBe(false)
    expect(isSnowPath('/wiki/login')).toBe(false)
    expect(isSnowPath('/register')).toBe(false)
  })

  it('does not mistake a document whose title starts with the same letters', () => {
    expect(isSnowPath('/wiki/gamer')).toBe(true)
    expect(isSnowPath('/wiki/loginpage')).toBe(true)
  })
})

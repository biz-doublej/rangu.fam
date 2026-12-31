import { describe, expect, it } from 'vitest'
import { isNewYearLetterShown } from './newYearLetter'

const kst = (text: string) => new Date(`${text}+09:00`)

describe('new year letter period', () => {
  it('is shown through January 2027, Korean time', () => {
    expect(isNewYearLetterShown(kst('2027-01-01T00:00:00'))).toBe(true)
    expect(isNewYearLetterShown(kst('2027-01-15T12:00:00'))).toBe(true)
    expect(isNewYearLetterShown(kst('2027-01-31T23:59:59'))).toBe(true)
  })

  it('is gone from February 1st and was not there before the new year', () => {
    expect(isNewYearLetterShown(kst('2027-02-01T00:00:00'))).toBe(false)
    expect(isNewYearLetterShown(kst('2026-12-31T23:59:59'))).toBe(false)
    // 이 편지는 2027년 것이다 — 다음 해 1월에 다시 나오지 않는다
    expect(isNewYearLetterShown(kst('2028-01-10T12:00:00'))).toBe(false)
  })

  it('counts the day in Korea, not where the reader is', () => {
    // 한국은 이미 2월 1일 0시 30분, UTC 로는 아직 1월 31일
    expect(isNewYearLetterShown(new Date('2027-01-31T15:30:00Z'))).toBe(false)
    // 한국은 1월 1일 0시 30분, UTC 로는 아직 12월 31일
    expect(isNewYearLetterShown(new Date('2026-12-31T15:30:00Z'))).toBe(true)
  })
})

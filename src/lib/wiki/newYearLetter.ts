/**
 * 2027년 새해 편지 — 이랑위키 대문 맨 위에 1월 한 달만 건다.
 * 날짜는 읽는 사람의 시간대가 아니라 한국 시간으로 센다 (1월 1일 0시부터 1월 31일 밤까지).
 */
export const NEW_YEAR_LETTER_PERIOD = {
  from: new Date('2027-01-01T00:00:00+09:00'),
  /** 이 시각부터는 보이지 않는다 */
  until: new Date('2027-02-01T00:00:00+09:00'),
} as const

export function isNewYearLetterShown(now: Date): boolean {
  const time = now.getTime()
  return time >= NEW_YEAR_LETTER_PERIOD.from.getTime() && time < NEW_YEAR_LETTER_PERIOD.until.getTime()
}

/** 대회 화면의 시각은 접속 위치와 무관하게 KST 로 보여준다. 서버·브라우저 결과가 같도록 Intl 을 쓰지 않는다. */
const KST_OFFSET = 9 * 60 * 60 * 1000
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
const pad = (value: number) => String(value).padStart(2, '0')

function kstParts(value: string | Date) {
  const shifted = new Date(new Date(value).getTime() + KST_OFFSET)
  return {
    year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate(),
    weekday: WEEKDAYS[shifted.getUTCDay()], hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes(),
  }
}

/** KST 날짜 'YYYY-MM-DD'. 출석 포인트의 하루 기준 */
export function kstDay(value: string | Date): string {
  const p = kstParts(value)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}
export function formatDate(value: string | Date): string {
  const p = kstParts(value)
  return `${p.month}월 ${p.day}일 (${p.weekday})`
}
export function formatTime(value: string | Date): string {
  const p = kstParts(value)
  return `${pad(p.hour)}:${pad(p.minute)}`
}
export function formatDateTime(value: string | Date): string {
  return `${formatDate(value)} ${formatTime(value)}`
}
/** <input type="datetime-local"> 값(KST) */
export function toKstInput(value: string | Date | null): string {
  return value ? `${kstDay(value)}T${formatTime(value)}` : ''
}
/** datetime-local 값을 KST 로 읽는다. 시간대가 붙은 ISO 문자열도 받는다. */
export function parseKst(value: string): Date | null {
  const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)
  const zoned = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:\d{2})$/.test(value)
  if (!local && !zoned) return null
  const date = new Date(local ? `${value}+09:00` : value)
  return Number.isNaN(date.getTime()) ? null : date
}
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '-'
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${pad(total % 60)}`
}

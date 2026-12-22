import { kstDay } from './time'

/** 규정으로 정해지는 일정과 추첨. DB·React 의존 없음. */
const DAY = 24 * 60 * 60 * 1000

export interface CupDates {
  /** 첫 경기 날짜 'YYYY-MM-DD' (KST). 아래 값도 같은 형식이고, 그날까지로 읽는다. */
  firstMatch: string
  /** 개최 공지 마감: 40일 전 (제13조) */
  notice: string
  /** 참가 신청 마감: 1개월 전 (제14조) */
  apply: string
  /** 모집을 최대로 늘렸을 때의 마감: 2주 뒤 (제14조) */
  applyExtended: string
  /** 선수 명단·팀명·팀 컬러 확정: 2주 전 (제8·11조) */
  roster: string
}

const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)

/** 한 달 전 같은 날. 그달에 없는 날이면 말일 */
function monthBefore(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  const last = new Date(Date.UTC(year, month - 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 2, Math.min(date, last))).toISOString().slice(0, 10)
}

export function cupDates(firstMatchAt: string | Date): CupDates {
  const firstMatch = kstDay(firstMatchAt)
  const apply = monthBefore(firstMatch)
  return { firstMatch, notice: shift(firstMatch, -40), apply, applyExtended: shift(apply, 14), roster: shift(firstMatch, -14) }
}

/** 첫 경기: 일정이 잡힌 정규 리그 경기 중 가장 이른 것. 없으면 시즌 시작일 */
export function firstMatchAt(
  season: { startsAt: string | Date | null },
  matches: Array<{ stage: string; status: string; scheduledAt: string | Date | null }>
): Date | null {
  const times = matches.filter((match) => match.stage === 'regular' && match.status !== 'canceled' && match.scheduledAt).map((match) => new Date(match.scheduledAt!).getTime())
  if (times.length) return new Date(Math.min(...times))
  return season.startsAt ? new Date(season.startsAt) : null
}

/** 명단 확정일(그날 자정까지)이 지났는지 */
export const isRosterLocked = (firstMatch: Date | null, now = new Date()) => firstMatch !== null && kstDay(now) > cupDates(firstMatch).roster

/**
 * 더블 라운드 로빈 대진 추첨(제27·34조). 팀 순서를 섞어 같은 라운드에 한 팀이 두 번 나오지 않게 짜고,
 * 두 번째 바퀴는 진영을 바꾼다.
 *
 * @param randomInt 0 이상 max 미만의 정수
 */
export function drawSchedule(teamIds: string[], randomInt: (max: number) => number): Array<{ blueTeamId: string; redTeamId: string }> {
  const slots: Array<string | null> = [...teamIds]
  for (let index = slots.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1)
    ;[slots[index], slots[other]] = [slots[other], slots[index]]
  }
  if (slots.length % 2) slots.push(null) // 홀수면 라운드마다 한 팀이 쉰다
  const first: Array<{ blueTeamId: string; redTeamId: string }> = []
  for (let round = 0; round < slots.length - 1; round += 1) {
    for (let index = 0; index < slots.length / 2; index += 1) {
      const pair = [slots[index], slots[slots.length - 1 - index]]
      if (round % 2) pair.reverse()
      if (pair[0] && pair[1]) first.push({ blueTeamId: pair[0], redTeamId: pair[1] })
    }
    slots.splice(1, 0, slots.pop()!)
  }
  return [...first, ...first.map(({ blueTeamId, redTeamId }) => ({ blueTeamId: redTeamId, redTeamId: blueTeamId }))]
}

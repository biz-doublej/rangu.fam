import type { MatchView } from './types'

/** 홈에 크게 보여줄 경기: 진행 중 → 가장 가까운 예정 → 마지막으로 끝난 경기. matches 는 일정순이다. */
export function featuredMatch(matches: MatchView[]): MatchView | null {
  const live = matches.find((match) => match.status === 'live')
  const next = matches.find((match) => match.status === 'scheduled' && match.scheduledAt) ?? matches.find((match) => match.status === 'scheduled')
  const done = matches.filter((match) => match.status === 'done').sort((a, b) => (a.finalizedAt ?? '').localeCompare(b.finalizedAt ?? ''))
  return live ?? next ?? done[done.length - 1] ?? null
}

/** 폴링이 필요한지. 진행 중이거나 시작 10분 전부터 시작 예정 6시간 뒤까지 */
export function needsPolling(matches: MatchView[], now = Date.now()): boolean {
  return matches.some((match) => {
    if (match.status === 'live') return true
    if (match.status !== 'scheduled' || !match.scheduledAt) return false
    const untilStart = new Date(match.scheduledAt).getTime() - now
    return untilStart < 10 * 60_000 && untilStart > -6 * 60 * 60_000
  })
}

import { isStaff, type PlayerRole } from './types'

/** 팀 명단 규정(제4~10조). DB·React 의존 없음. */
export const MAX_PLAYERS = 7
export const MAX_STARTERS = 5
export const MAX_SUBS = 2

export interface RosterEntry {
  id?: string
  teamId: string
  nickname: string
  role: PlayerRole
  isCaptain: boolean
  isMember: boolean
  isActive: boolean
  riotGameName?: string | null
  riotTagLine?: string | null
}

const normalized = (value: string) => value.replace(/\s/g, '').toLowerCase()
const riotKey = (entry: RosterEntry) => (entry.riotGameName ? normalized(`${entry.riotGameName}#${entry.riotTagLine ?? ''}`) : null)

/** 이 사람을 등록하거나 고칠 수 없는 이유. 괜찮으면 null. others 는 같은 시즌의 나머지 사람들이다. */
export function rosterConflict(entry: RosterEntry, others: RosterEntry[]): string | null {
  if (!entry.isActive) return entry.isCaptain ? '주장은 명단에서 뺄 수 없습니다. 후임 주장을 먼저 정해 주세요.' : null
  if (entry.isCaptain && isStaff(entry.role)) return '감독과 코치는 주장이 될 수 없습니다.'
  const active = others.filter((other) => other.isActive)
  const twin = active.find((other) => normalized(other.nickname) === normalized(entry.nickname) || (riotKey(entry) !== null && riotKey(other) === riotKey(entry)))
  if (twin) return `이미 등록된 사람입니다(${twin.nickname}). 한 사람은 한 팀에 한 번만 등록할 수 있습니다.`
  const team = [...active.filter((other) => other.teamId === entry.teamId), entry]
  if (entry.role === 'HEAD' && team.filter((item) => item.role === 'HEAD').length > 1) return '감독은 한 명만 둘 수 있습니다.'
  if (isStaff(entry.role)) return null
  const players = team.filter((item) => !isStaff(item.role))
  const subs = players.filter((item) => item.role === 'SUB').length
  if (subs > MAX_SUBS) return `후보 선수는 ${MAX_SUBS}명까지 등록할 수 있습니다.`
  if (players.length - subs > MAX_STARTERS) return `주전 선수는 ${MAX_STARTERS}명까지 등록할 수 있습니다.`
  return null
}

/** 참가 요건에서 아직 모자란 점. 명단을 채우는 중일 수 있으므로 막지 않고 알려 준다. */
export function rosterGaps(entries: Array<Pick<RosterEntry, 'role' | 'isCaptain' | 'isMember' | 'isActive'>>): string[] {
  const active = entries.filter((entry) => entry.isActive)
  const starters = active.filter((entry) => !isStaff(entry.role) && entry.role !== 'SUB').length
  return [
    ...(starters < MAX_STARTERS ? [`주전 선수가 ${MAX_STARTERS - starters}명 모자랍니다.`] : []),
    ...(active.some((entry) => entry.isCaptain) ? [] : ['주장이 없습니다.']),
    ...(active.some((entry) => entry.isMember) ? [] : ['작업공작소 소속 인원이 없습니다.']),
  ]
}

/** 팀의 최종 책임자: 감독 → 코치 → 주장 (제5조) */
export function teamLead<T extends Pick<RosterEntry, 'role' | 'isCaptain' | 'isActive'>>(entries: T[]): T | null {
  const active = entries.filter((entry) => entry.isActive)
  return active.find((entry) => entry.role === 'HEAD') ?? active.find((entry) => entry.role === 'COACH') ?? active.find((entry) => entry.isCaptain) ?? null
}

import { parseKst } from './time'
import {
  MATCH_STAGES, PLAYER_ROLES, SEASON_STATUSES, withDefaultRules,
  type ClipProvider, type LeagueRules,
} from './types'
import { LeagueError } from './http'

type Check<T> = (value: unknown, label: string) => T
type Spec = Record<string, { label: string; check: Check<unknown>; required?: boolean }>

const fail = (message: string): never => {
  throw new LeagueError(message)
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

const isEmpty = (value: unknown) => value === null || value === undefined || (typeof value === 'string' && !value.trim())
const optional = <T>(check: Check<T>): Check<T | null> => (value, label) => (isEmpty(value) ? null : check(value, label))

const text = (max: number): Check<string> => (value, label) => {
  if (typeof value !== 'string' || !value.trim()) return fail(`${label}을(를) 입력해 주세요.`)
  const trimmed = value.trim()
  return trimmed.length > max ? fail(`${label}은(는) ${max}자 이하로 입력해 주세요.`) : trimmed
}
export const intIn = (min: number, max: number): Check<number> => (value, label) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max
    ? number
    : fail(`${label}은(는) ${min}~${max} 사이의 정수여야 합니다.`)
}
const bool: Check<boolean> = (value, label) => (typeof value === 'boolean' ? value : fail(`${label} 값이 올바르지 않습니다.`))
const oneOf = <T extends string | number>(values: readonly T[]): Check<T> => (value, label) =>
  values.includes(value as T) ? (value as T) : fail(`${label} 값이 올바르지 않습니다.`)
const uuid: Check<string> = (value, label) => (isUuid(value) ? value : fail(`${label}을(를) 다시 골라 주세요.`))
const slug: Check<string> = (value, label) =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(value) ? value : fail(`${label}은(는) 영문 소문자·숫자·하이픈만 쓸 수 있습니다.`)
const hex: Check<string> = (value, label) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : fail(`${label}은(는) #RRGGBB 형식이어야 합니다.`)
const kstDate: Check<Date> = (value, label) => (typeof value === 'string' && parseKst(value)) || fail(`${label} 형식이 올바르지 않습니다.`)

/** http(s) 주소만 받는다. javascript: 같은 주소가 링크로 나가지 않게 한다. */
const webUrl: Check<string> = (value, label) => {
  try {
    const url = new URL(String(value))
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString()
  } catch {
    // 아래에서 처리
  }
  return fail(`${label}은(는) http(s) 주소여야 합니다.`)
}
/** 위키 업로드 이미지(/api/images/serve/…) 또는 외부 https 이미지 */
export const imageUrl: Check<string> = (value, label) =>
  typeof value === 'string' && /^\/api\/images\/serve\/[\w.-]+$/.test(value) ? value : webUrl(value, label)

/** spec 에 있는 항목만 골라 검사한다. partial 이면 보낸 항목만 본다. */
function parse(input: Record<string, unknown>, spec: Spec, partial: boolean): Record<string, any> {
  const result: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(spec)) {
    if (!(key in input)) {
      if (!partial && field.required) fail(`${field.label}을(를) 입력해 주세요.`)
      continue
    }
    result[key] = field.check(input[key], field.label)
  }
  if (partial && Object.keys(result).length === 0) fail('바꿀 내용이 없습니다.')
  return result
}

const rules: Check<LeagueRules> = (value) => {
  if (!value || typeof value !== 'object') return fail('규칙 형식이 올바르지 않습니다.')
  const input = withDefaultRules(value as Partial<LeagueRules>)
  const bestOf = oneOf([1, 3, 5] as const)
  const teamList = (list: unknown, message: string): string[] =>
    Array.isArray(list) && list.every(isUuid) && new Set(list).size === list.length ? list : fail(message)
  const manualOrder = teamList(input.manualOrder, '동률 순위에 같은 팀이 두 번 들어 있거나 값이 올바르지 않습니다.')
  const finalists = teamList(input.finalists, '파이널 라운드 진출팀에 같은 팀이 두 번 들어 있거나 값이 올바르지 않습니다.')
  if (![0, 2, 4].includes(finalists.length)) fail('파이널 라운드 진출팀은 2팀 또는 4팀으로 정해 주세요.')
  return {
    pointsWin: intIn(0, 100)(input.pointsWin, '승점(승)'),
    pointsLoss: intIn(0, 100)(input.pointsLoss, '승점(패)'),
    bestOf: {
      regular: bestOf(input.bestOf.regular, '정규 리그 경기 방식'),
      semi: bestOf(input.bestOf.semi, '준결승 경기 방식'),
      final: bestOf(input.bestOf.final, '결승 경기 방식'),
    },
    manualOrder,
    finalists,
    eventPointsWin: intIn(0, 100)(input.eventPointsWin, '이벤트 승점'),
    points: {
      signup: intIn(0, 1_000_000)(input.points.signup, '첫 참여 포인트'),
      daily: intIn(0, 100_000)(input.points.daily, '출석 포인트'),
      minStake: intIn(1, 100_000)(input.points.minStake, '최소 베팅'),
    },
  }
}

const SPECS = {
  seasons: {
    slug: { label: '시즌 주소', check: slug, required: true },
    name: { label: '시즌 이름', check: text(60), required: true },
    status: { label: '시즌 상태', check: oneOf(SEASON_STATUSES) },
    rules: { label: '규칙', check: rules },
    startsAt: { label: '시작 일시', check: optional(kstDate) },
    endsAt: { label: '종료 일시', check: optional(kstDate) },
  },
  teams: {
    slug: { label: '팀 주소', check: slug, required: true },
    name: { label: '팀 이름', check: text(30), required: true },
    shortName: { label: '약칭', check: text(4), required: true },
    color: { label: '팀 컬러', check: hex, required: true },
    colorDark: { label: '팀 컬러(다크)', check: hex, required: true },
    emblemUrl: { label: '엠블럼', check: optional(imageUrl) },
    motto: { label: '출사표', check: optional(text(80)) },
    intro: { label: '팀 소개', check: optional(text(600)) },
    sortOrder: { label: '표시 순서', check: intIn(0, 99) },
    disbanded: { label: '해체', check: bool },
    approvalNote: { label: '승인 사유', check: optional(text(200)) },
  },
  players: {
    teamId: { label: '팀', check: uuid, required: true },
    nickname: { label: '닉네임', check: text(24), required: true },
    riotGameName: { label: 'Riot ID', check: optional(text(24)) },
    riotTagLine: { label: 'Riot 태그', check: optional(text(8)) },
    role: { label: '포지션', check: oneOf(PLAYER_ROLES), required: true },
    isCaptain: { label: '주장', check: bool },
    isMember: { label: '작업공작소 소속', check: bool },
    isActive: { label: '명단 등록', check: bool },
    approvalNote: { label: '승인 사유', check: optional(text(200)) },
    wikiUserId: { label: '위키 계정', check: optional(uuid) },
    mostChamps: {
      label: '주력 챔피언',
      check: (value: unknown) =>
        Array.isArray(value) && value.length <= 5 && value.every((item) => typeof item === 'string' && /^[A-Za-z0-9]{1,24}$/.test(item))
          ? value
          : fail('주력 챔피언은 5개까지 고를 수 있습니다.'),
    },
  },
  matches: {
    stage: { label: '단계', check: oneOf(MATCH_STAGES), required: true },
    round: { label: '라운드', check: intIn(1, 999) },
    label: { label: '경기 이름', check: optional(text(40)) },
    blueTeamId: { label: '블루 팀', check: optional(uuid) },
    redTeamId: { label: '레드 팀', check: optional(uuid) },
    bestOf: { label: '경기 방식', check: oneOf([1, 3, 5] as const) },
    scheduledAt: { label: '경기 일시', check: optional(kstDate) },
    // 'done' 은 결과 확정으로만 바뀐다
    status: { label: '경기 상태', check: oneOf(['scheduled', 'live', 'canceled'] as const) },
    isPaused: { label: '경기 중단', check: bool },
    supervisor: { label: '관전 운영위원', check: optional(text(40)) },
    streamUrl: { label: '중계 주소', check: optional(webUrl) },
    discordUrl: { label: '디스코드 주소', check: optional(webUrl) },
  },
  clips: {
    title: { label: '제목', check: text(80), required: true },
    url: { label: '클립 주소', check: webUrl, required: true },
    matchId: { label: '경기', check: optional(uuid) },
    gameId: { label: '세트', check: optional(uuid) },
    playerId: { label: '선수', check: optional(uuid) },
  },
} satisfies Record<string, Spec>

export type EditableResource = keyof typeof SPECS
export const isEditable = (value: string): value is EditableResource => Object.prototype.hasOwnProperty.call(SPECS, value)

export function parseResource(resource: EditableResource, input: Record<string, unknown>, partial: boolean) {
  return parse(input, SPECS[resource], partial)
}

const CLIP_HOSTS: Array<[RegExp, ClipProvider]> = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)chzzk\.naver\.com$/, 'chzzk'],
  [/(^|\.)(sooplive\.co\.kr|sooplive\.com|afreecatv\.com)$/, 'soop'],
]
/** 주소로 클립 서비스를 알아낸다. 지원하지 않는 곳이면 null */
export function clipProvider(url: string): ClipProvider | null {
  const host = new URL(url).hostname.toLowerCase()
  return CLIP_HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? null
}

/**
 * 이랑위키 눈 내리기 — 언제, 어디에 눈이 오는지 정한다.
 *
 * 켜짐 여부는 세 가지가 겹쳐서 정해진다.
 *  1. 운영진 설정(SnowMode): 기간에 맞춤(auto) · 항상 켬(on) · 끔(off)
 *  2. 기간: 1월 1일 ~ 1월 30일, 한국 시간 기준
 *  3. 읽는 사람의 외관 설정: 끌 수 있고, '움직임 줄이기'를 켠 기기는 기본이 끔
 */

/** 운영진 설정. auto 는 기간을 따른다. */
export type SnowMode = 'auto' | 'on' | 'off'

export const SNOW_MODES: readonly SnowMode[] = ['auto', 'on', 'off']

/** [월, 일] 쌍. from 이 to 보다 늦으면 해를 넘기는 기간이다(예: 12/20 ~ 1/10). */
export interface SnowSeason {
  from: readonly [number, number]
  to: readonly [number, number]
}

export const SNOW_SEASON: SnowSeason = { from: [1, 1], to: [1, 30] }

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 기간 안인지 본다. 날짜는 보는 사람의 시간대가 아니라 한국 시간으로 센다. */
export function isSnowSeason(now: Date, season: SnowSeason = SNOW_SEASON): boolean {
  const kst = new Date(now.getTime() + KST_OFFSET_MS)
  const today = (kst.getUTCMonth() + 1) * 100 + kst.getUTCDate()
  const from = season.from[0] * 100 + season.from[1]
  const to = season.to[0] * 100 + season.to[1]
  return from <= to ? today >= from && today <= to : today >= from || today <= to
}

export function normalizeSnowMode(value: unknown): SnowMode {
  return value === 'on' || value === 'off' ? value : 'auto'
}

/** 사이트 차원에서 눈이 오는 때인지. 읽는 사람의 설정은 여기서 보지 않는다. */
export function isSnowOn(mode: SnowMode, now: Date): boolean {
  if (mode === 'on') return true
  if (mode === 'off') return false
  return isSnowSeason(now)
}

/** 외관 설정에 저장된 값(on/off)을 실제 켜짐 여부로 바꾼다. 고른 적이 없으면 '움직임 줄이기'를 따른다. */
export function resolveSnowPreference(saved: unknown, prefersReducedMotion: boolean): boolean {
  if (saved === 'on') return true
  if (saved === 'off') return false
  return !prefersReducedMotion
}

/** 눈이 방해가 되는 화면 — 게임센터(게임 화면을 가린다)와 로그인·가입. */
const NO_SNOW_PATHS = /^(?:\/wiki)?\/(?:game|login|register)(?:\/|$)/

/** 이 경로에 눈을 내릴지. irang.wiki 는 경로에 /wiki 가 없어서 두 모양을 다 본다. */
export function isSnowPath(pathname: string | null | undefined): boolean {
  return !NO_SNOW_PATHS.test(pathname || '/')
}

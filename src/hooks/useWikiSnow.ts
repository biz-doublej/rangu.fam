'use client'

import { useEffect, useState } from 'react'
import { isSnowOn, normalizeSnowMode, resolveSnowPreference, type SnowMode } from '@/lib/wiki/season'

export const WIKI_APPEARANCE_KEY = 'irangwiki-appearance'
/** 외관 설정이 바뀌면 같은 창 안에서 이 이벤트로 알린다 (storage 이벤트는 다른 탭에만 간다). */
export const WIKI_APPEARANCE_EVENT = 'irangwiki-appearance'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

let modeRequest: Promise<SnowMode> | null = null

/** 운영진 설정은 한 번만 물어보고 화면들이 나눠 쓴다. 못 읽으면 기간을 따른다. */
function fetchSnowMode(): Promise<SnowMode> {
  modeRequest ??= fetch('/api/wiki/snow')
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => normalizeSnowMode(data?.mode))
    .catch(() => 'auto' as SnowMode)
  return modeRequest
}

/** 사이트 차원에서 지금 눈이 오는 때인지 (운영진 설정 + 기간). 확인이 끝나기 전에는 false. */
export function useSnowAvailable(): boolean {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetchSnowMode().then((mode) => {
      if (!cancelled) setAvailable(isSnowOn(mode, new Date()))
    })
    return () => {
      cancelled = true
    }
  }, [])
  return available
}

/** 외관 설정에 저장된 눈 값('on' · 'off'). 고른 적이 없으면 undefined. */
export function readSavedSnow(): 'on' | 'off' | undefined {
  try {
    const saved = JSON.parse(window.localStorage.getItem(WIKI_APPEARANCE_KEY) || '{}')?.snow
    return saved === 'on' || saved === 'off' ? saved : undefined
  } catch {
    return undefined
  }
}

export function readSnowPreference(): boolean {
  return resolveSnowPreference(readSavedSnow(), window.matchMedia(REDUCED_MOTION_QUERY).matches)
}

/** 읽는 사람이 눈을 켜 두었는지. 외관 설정이나 '움직임 줄이기'가 바뀌면 따라 바뀐다. */
export function useSnowPreference(): boolean {
  const [wanted, setWanted] = useState(false)
  useEffect(() => {
    const update = () => setWanted(readSnowPreference())
    const media = window.matchMedia(REDUCED_MOTION_QUERY)
    update()
    window.addEventListener(WIKI_APPEARANCE_EVENT, update)
    window.addEventListener('storage', update)
    media.addEventListener?.('change', update)
    return () => {
      window.removeEventListener(WIKI_APPEARANCE_EVENT, update)
      window.removeEventListener('storage', update)
      media.removeEventListener?.('change', update)
    }
  }, [])
  return wanted
}

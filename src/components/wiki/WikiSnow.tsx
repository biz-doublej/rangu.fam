'use client'

import React, { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Snowflake, Trash2 } from 'lucide-react'
import { useSnowAvailable, useSnowPreference } from '@/hooks/useWikiSnow'
import { isSnowPath } from '@/lib/wiki/season'
import { createSnowScene, type SnowScene } from './snowScene'

/**
 * 이랑위키 눈 — 눈이 내리고, 바닥과 패널 위에 쌓이고, 쌓인 눈으로 눈사람을 만든다.
 *
 * 켜지는 조건: 운영진 설정·기간(useSnowAvailable) + 읽는 사람의 외관 설정(useSnowPreference)
 * + 눈을 내리는 화면(isSnowPath). 캔버스는 클릭을 받지 않아 문서를 읽고 고치는 데 걸리지 않는다.
 *
 * 눈사람은 눈꽃 단추로 "눈사람 모드"를 켜고 눈을 끌거나, 모드 없이 눈을 길게 눌러 만든다.
 */
export function WikiSnow() {
  const pathname = usePathname()
  const available = useSnowAvailable()
  const wanted = useSnowPreference()
  const active = available && wanted && isSnowPath(pathname)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<SnowScene | null>(null)
  const [building, setBuilding] = useState(false)
  const [made, setMade] = useState(0)

  useEffect(() => {
    if (!active || !canvasRef.current) return
    const scene = createSnowScene(canvasRef.current, { onCount: ({ balls, snowmen }) => setMade(balls + snowmen) })
    sceneRef.current = scene
    return () => {
      scene.destroy()
      sceneRef.current = null
      setBuilding(false)
    }
  }, [active])

  useEffect(() => {
    sceneRef.current?.setBuilding(building)
    if (!building) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBuilding(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [building])

  if (!active) return null

  // 휴대폰에서는 전역 단추 규칙(안쪽 여백)이 아이콘을 찌그러뜨리므로 여백을 없애고 터치 크기(44px)로 키운다
  const toolClass =
    'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border p-0 shadow-sm sm:h-9 sm:w-9 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--wiki-link)]'
  const idleClass =
    'border-[color:var(--wiki-rule-strong)] bg-[color:var(--wiki-panel)] text-[color:var(--wiki-ink-muted)] hover:text-[color:var(--wiki-link)]'

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className="wiki-snow pointer-events-none fixed inset-0 z-[20] h-full w-full" />
      <div data-snow-tools className="wiki-snow fixed bottom-14 right-3 z-[25] flex items-center gap-2">
        {building && (
          <p className="max-w-[15rem] rounded-md border border-[color:var(--wiki-rule)] bg-[color:var(--wiki-panel)] px-2.5 py-1.5 text-xs leading-snug text-[color:var(--wiki-ink-soft)] shadow-sm">
            바닥의 눈을 끌어 눈덩이를 굴리고, 작은 눈덩이를 들어 큰 눈덩이 위에 올리세요.
          </p>
        )}
        {building && made > 0 && (
          <button
            type="button"
            className={`${toolClass} ${idleClass}`}
            onClick={() => sceneRef.current?.clear()}
            title="눈덩이와 눈사람 치우기"
            aria-label="눈덩이와 눈사람 치우기"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          className={`${toolClass} ${
            building ? 'border-[color:var(--wiki-link)] bg-[color:var(--wiki-link)] text-white' : idleClass
          }`}
          onClick={() => setBuilding((value) => !value)}
          aria-pressed={building}
          title={building ? '눈사람 모드 끄기 (Esc)' : '눈사람 만들기 — 모드 없이도 눈을 길게 누르면 됩니다'}
          aria-label="눈사람 모드"
        >
          <Snowflake className="h-4 w-4" />
        </button>
      </div>
    </>
  )
}

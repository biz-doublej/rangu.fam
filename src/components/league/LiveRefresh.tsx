'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

/** 진행 중이거나 곧 시작할 경기가 있을 때만 15초마다 점수를 확인하고, 바뀌었으면 화면을 새로 읽는다. */
export function LiveRefresh({ enabled }: { enabled: boolean }) {
  const router = useRouter()
  const last = useRef<string | null>(null)
  /** 화면 데이터는 30초 캐시라 바뀐 직후에는 옛 내용이 올 수 있다. 바뀐 뒤 몇 번 더 읽는다. */
  const refreshes = useRef(0)
  useEffect(() => {
    if (!enabled) return
    const check = async () => {
      if (document.hidden) return
      const data = await fetch('/api/league/live').then((response) => (response.ok ? response.json() : null)).catch(() => null)
      if (!data) return
      const snapshot = JSON.stringify(data.matches)
      if (last.current !== null && last.current !== snapshot) refreshes.current = 3
      last.current = snapshot
      if (refreshes.current > 0) {
        refreshes.current -= 1
        router.refresh()
      }
    }
    void check()
    const timer = window.setInterval(check, 15_000)
    return () => window.clearInterval(timer)
  }, [enabled, router])
  return null
}

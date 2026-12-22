'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

/** 진행 중이거나 곧 시작할 경기가 있을 때만 15초마다 점수를 확인하고, 바뀌었으면 화면을 새로 읽는다. */
export function LiveRefresh({ enabled }: { enabled: boolean }) {
  const router = useRouter()
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    const check = async () => {
      if (document.hidden) return
      const data = await fetch('/api/league/live').then((response) => (response.ok ? response.json() : null)).catch(() => null)
      if (!data) return
      const snapshot = JSON.stringify(data.matches)
      if (last.current !== null && last.current !== snapshot) router.refresh()
      last.current = snapshot
    }
    void check()
    const timer = window.setInterval(check, 15_000)
    return () => window.clearInterval(timer)
  }, [enabled, router])
  return null
}

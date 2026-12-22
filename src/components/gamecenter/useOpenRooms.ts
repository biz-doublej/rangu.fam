'use client'

import { useEffect, useState } from 'react'
import type { RoomSummary } from '@/games/rooms/list'
import { gcFetch } from './useGamecenterMe'

const POLL_MS = 10_000

export interface OpenRooms {
  status: 'loading' | 'ready' | 'error'
  rooms: RoomSummary[]
}

export const OPEN_ROOMS_LOADING: OpenRooms = { status: 'loading', rooms: [] }

/** 로비의 열린 방 목록. 화면이 보이는 동안만 10초마다 새로 읽는다. */
export function useOpenRooms(enabled: boolean): OpenRooms {
  const [state, setState] = useState<OpenRooms>(OPEN_ROOMS_LOADING)

  useEffect(() => {
    if (!enabled) return
    let stopped = false
    let busy = false

    const load = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const { rooms } = await gcFetch<{ rooms: RoomSummary[] }>('/api/gamecenter/rooms')
        if (!stopped) setState({ status: 'ready', rooms })
      } catch {
        if (!stopped) setState({ status: 'error', rooms: [] })
      } finally {
        busy = false
      }
    }

    load()
    const timer = window.setInterval(load, POLL_MS)
    document.addEventListener('visibilitychange', load)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [enabled])

  return state
}

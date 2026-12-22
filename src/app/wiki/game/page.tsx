'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { GamecenterFrame, formatPoints } from '@/components/gamecenter/GamecenterFrame'
import { LobbyBuilding } from '@/components/gamecenter/LobbyBuilding'
import { RoomEntry } from '@/components/gamecenter/RoomEntry'
import { gcPost, useGamecenterMe } from '@/components/gamecenter/useGamecenterMe'
import { useOpenRooms } from '@/components/gamecenter/useOpenRooms'
import { gaugeSegments, stampStates } from '@/lib/gamecenter/lobby'

export default function GamecenterLobbyPage() {
  const { me, error, loading, reload } = useGamecenterMe()
  const openRooms = useOpenRooms(Boolean(me))
  const [checkingIn, setCheckingIn] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)

  const handleCheckIn = async () => {
    setCheckingIn(true)
    try {
      const result = await gcPost<{
        alreadyCheckedIn: boolean
        awarded: number
        streakBonus: boolean
        streakDays: number
      }>('/api/gamecenter/checkin')
      setNotice({
        tone: 'success',
        text: result.alreadyCheckedIn
          ? '오늘은 이미 출석했습니다.'
          : result.streakBonus
            ? `출석 완료! ${result.streakDays}일 연속 보너스까지 +${result.awarded}P`
            : `출석 완료! +${result.awarded}P`,
      })
      await reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: (err as Error).message })
    } finally {
      setCheckingIn(false)
    }
  }

  return (
    <GamecenterFrame
      active="lobby"
      subtitle="게임을 하고 이랑 포인트(P)를 모아 상점에서 교환하세요."
      me={me}
      loading={loading}
      error={error}
    >
      {me && (
        <div className="space-y-6">
          {notice && (
            <p role="status" className={`wiki-mbox wiki-mbox--${notice.tone}`}>
              {notice.text}
            </p>
          )}

          <section className="gc-status" aria-label="내 지갑">
            <div className="flex flex-col gap-0.5">
              <span className="gc-status__label">내 포인트</span>
              <span className="flex items-baseline gap-2.5">
                <span className="gc-status__points tabular-nums">{formatPoints(me.wallet.balance)}</span>
                <Link href="/wiki/game/shop" className="text-[13px] font-bold text-[#fff] underline">
                  상점
                </Link>
              </span>
            </div>

            <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
              <span className="flex justify-between">
                <span className="gc-status__label">오늘 게임 보상</span>
                <span className="font-mono text-xs text-[#fff]">
                  {me.daily.earned} / {formatPoints(me.daily.cap)}
                </span>
              </span>
              <div
                className="gc-gauge gc-gauge--night"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={me.daily.cap}
                aria-valuenow={me.daily.earned}
                aria-label="오늘 받은 게임 보상"
              >
                {gaugeSegments(me.daily.earned, me.daily.cap).map((on, index) => (
                  <span key={index} className={on ? 'is-on' : undefined} />
                ))}
              </div>
              <span className="text-[11px] text-[#CFC8E6]">출석과 주간 랭킹 보상은 상한에 포함되지 않아요.</span>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="gc-status__label">출석 도장 · {me.wallet.streakDays}일 연속</span>
              <div className="gc-stamps">
                {stampStates(me.wallet.streakDays, me.wallet.checkedInToday).map((state, index) => (
                  <span key={index} className={`gc-stamp gc-stamp--${state}`} aria-hidden>
                    {state === 'stamped' ? '랑' : state === 'today' ? '오늘' : state === 'bonus' ? '★' : ''}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={handleCheckIn}
                  disabled={checkingIn || me.wallet.checkedInToday}
                  className="gc-status__button"
                >
                  {me.wallet.checkedInToday ? '오늘 출석 완료' : checkingIn ? '찍는 중' : '쾅! +10P'}
                </button>
              </div>
            </div>
          </section>

          <LobbyBuilding openRooms={openRooms}>
            <RoomEntry />
          </LobbyBuilding>
        </div>
      )}
    </GamecenterFrame>
  )
}

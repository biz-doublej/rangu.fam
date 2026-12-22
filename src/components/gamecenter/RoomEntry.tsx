'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '@/games/rooms/base'

/** 로비 건물의 출입문: 받은 코드를 칸마다 한 글자씩 보며 입장한다. 방 만들기는 층별 게임 카드에서 한다. */
export function RoomEntry() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  const join = (event: React.FormEvent) => {
    event.preventDefault()
    const normalized = normalizeRoomCode(code)
    if (!normalized) {
      setError(`방 코드는 ${ROOM_CODE_LENGTH}자리입니다.`)
      return
    }
    router.push(`/wiki/game/room/${normalized}`)
  }

  const letters = Array.from({ length: ROOM_CODE_LENGTH }, (_, index) => code.replace(/[^A-Z0-9]/g, '')[index] ?? '')

  return (
    <section id="rooms" className="gc-door scroll-mt-24" aria-labelledby="gc-rooms">
      <div className="flex flex-col gap-0.5">
        <h2 id="gc-rooms" className="gc-door__title">
          출입문 · 코드로 들어가기
        </h2>
        <p className="text-[13px] text-[#4A3A00]">친구가 보낸 {ROOM_CODE_LENGTH}자리 코드를 칸마다 한 글자씩 넣어요.</p>
      </div>
      <form onSubmit={join} className="flex flex-wrap items-center gap-2.5">
        <div className="gc-slots">
          {letters.map((letter, index) => (
            <span key={index} aria-hidden>
              {letter}
            </span>
          ))}
          {/* 실제 입력칸은 투명하게 칸 위에 겹쳐 둔다 */}
          <input
            value={code}
            onChange={(event) => {
              setCode(event.target.value.toUpperCase())
              setError(null)
            }}
            maxLength={ROOM_CODE_LENGTH + 2}
            aria-label="방 코드"
            autoCapitalize="characters"
            autoComplete="off"
            className="gc-slots__input"
          />
        </div>
        <button type="submit" className="gc-door__enter">
          입장
        </button>
        {error && (
          <p role="alert" className="w-full text-xs font-bold text-[#A3202F]">
            {error}
          </p>
        )}
      </form>
      <p className="text-[13px] text-[#4A3A00]">
        퀴즈 배틀은 각자{' '}
        <Link href="/wiki/game/quiz/answers" className="font-bold text-[#1E1A2E] underline">
          내 답 채우기
        </Link>
        에서 10개 이상 답해 둬야 해요.
      </p>
    </section>
  )
}

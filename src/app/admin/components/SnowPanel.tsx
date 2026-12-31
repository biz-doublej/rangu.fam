'use client'

import React, { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { isSnowOn, type SnowMode } from '@/lib/wiki/season'
import { Badge, Panel, filterClass, jsonInit, requestJson } from './adminUi'

const CHOICES: Array<{ key: SnowMode; label: string }> = [
  { key: 'auto', label: '기간에만' },
  { key: 'on', label: '항상 켜기' },
  { key: 'off', label: '끄기' },
]

/** 위키에 눈을 내릴지 정한다. 고른 적이 없으면 기간(1월 1일 ~ 1월 30일)을 따른다. */
export function SnowPanel() {
  const [mode, setMode] = useState<SnowMode | null>(null)
  const [tableReady, setTableReady] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    requestJson('/api/admin/snow')
      .then((data) => {
        setMode(data.mode)
        setTableReady(data.tableReady)
      })
      .catch((error) => toast.error((error as Error).message))
  }, [])

  const choose = async (next: SnowMode) => {
    if (next === mode || saving) return
    setSaving(true)
    try {
      await requestJson('/api/admin/snow', jsonInit('PUT', { mode: next }))
      setMode(next)
      setTableReady(true)
      toast.success('눈 설정을 저장했습니다.')
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel
      title="눈 내리기"
      description="1월 1일부터 1월 30일까지(한국 시간) 위키 문서 화면에 눈이 내리고 쌓입니다. 기간과 상관없이 켜거나 끌 수 있습니다. 읽는 사람은 대문의 외관 설정에서 각자 끌 수 있고, 게임센터와 로그인 화면에는 내리지 않습니다."
    >
      {!tableReady && (
        <p className="mb-3 text-[13px] text-adm-warn">
          운영 설정 표가 아직 없어 기간만 따르고 있습니다. 바꾸려면 서버와 DB 탭에서 &quot;관리자 도구 표&quot;를 먼저 실행해 주세요.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1" role="group" aria-label="눈 내리기 설정">
          {CHOICES.map((choice) => (
            <button
              key={choice.key}
              type="button"
              className={filterClass(mode === choice.key)}
              aria-pressed={mode === choice.key}
              disabled={mode === null || saving}
              onClick={() => choose(choice.key)}
            >
              {choice.label}
            </button>
          ))}
        </div>
        {mode !== null &&
          (isSnowOn(mode, new Date()) ? <Badge tone="cyan">지금 눈이 내리는 중</Badge> : <Badge>지금은 내리지 않음</Badge>)}
      </div>
    </Panel>
  )
}

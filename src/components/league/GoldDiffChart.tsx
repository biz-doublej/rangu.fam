'use client'

import React, { useId, useState } from 'react'
import type { GoldPoint, TeamView } from '@/lib/league/types'
import { findTeam, teamColor } from './team'

const HEIGHT = 200
/** 축 끝을 천 단위로 올림한다. */
const niceMax = (value: number) => Math.ceil(value / 1000) * 1000
const gold = (value: number) => value.toLocaleString('ko-KR')

/** 분당 골드 차이. 0 위는 블루 진영 팀, 아래는 레드 진영 팀이 앞선 구간이다. */
export function GoldDiffChart({ points, teams, blueTeamId, redTeamId }: { points: GoldPoint[]; teams: TeamView[]; blueTeamId: string; redTeamId: string }) {
  const clip = useId().replace(/:/g, '')
  const [active, setActive] = useState<number | null>(null)
  if (points.length < 2) return null
  const first = points[0].min
  const last = points[points.length - 1].min
  const max = niceMax(Math.max(...points.map((point) => Math.abs(point.diff)), 1))
  const x = (min: number) => ((min - first) / (last - first)) * 100
  const y = (diff: number) => HEIGHT / 2 - (diff / max) * (HEIGHT / 2 - 8)
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(point.min)},${y(point.diff)}`).join('')
  const area = `${line}L100,${HEIGHT / 2}L0,${HEIGHT / 2}Z`
  const name = (diff: number) => findTeam(teams, diff > 0 ? blueTeamId : redTeamId)?.name
  const describe = (point: GoldPoint) => (point.diff === 0 ? '동률' : `${name(point.diff)} +${gold(Math.abs(point.diff))}`)
  const pointed = active === null ? null : points[active]
  const nearest = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const at = ((event.clientX - box.left) / box.width) * 100
    setActive(points.reduce((best, point, index) => (Math.abs(x(point.min) - at) < Math.abs(x(points[best].min) - at) ? index : best), 0))
  }
  const onKey = (event: React.KeyboardEvent) => {
    const move = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!move) return
    event.preventDefault()
    setActive((current) => Math.min(points.length - 1, Math.max(0, (current ?? (move > 0 ? -1 : points.length)) + move)))
  }
  return (
    <section>
      <h3 className="lg-h3">골드 차이</h3>
      <div className="lg-panel lg-gold">
        <div className="lg-gold__plot" style={{ height: HEIGHT }} tabIndex={0} role="img" aria-label={`골드 차이 그래프. 마지막 기록 ${last}분, ${describe(points[points.length - 1])}. 좌우 화살표로 시각별 값을 볼 수 있습니다.`}
          onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={() => setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
          <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden>
            <clipPath id={`${clip}-t`}><rect width="100" height={HEIGHT / 2} /></clipPath>
            <clipPath id={`${clip}-b`}><rect y={HEIGHT / 2} width="100" height={HEIGHT / 2} /></clipPath>
            <path d={area} clipPath={`url(#${clip}-t)`} fill={teamColor(teams, blueTeamId)} opacity=".4" />
            <path d={area} clipPath={`url(#${clip}-b)`} fill={teamColor(teams, redTeamId)} opacity=".4" />
            <line x1="0" x2="100" y1={HEIGHT / 2} y2={HEIGHT / 2} stroke="var(--wiki-rule-strong)" vectorEffect="non-scaling-stroke" />
            {pointed && <line x1={x(pointed.min)} x2={x(pointed.min)} y1="0" y2={HEIGHT} stroke="var(--wiki-ink-muted)" vectorEffect="non-scaling-stroke" />}
            <path d={line} fill="none" stroke="var(--wiki-ink)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="lg-gold__side" style={{ top: 0 }}>{findTeam(teams, blueTeamId)?.name} 우세 (+{gold(max)})</span>
          <span className="lg-gold__side" style={{ bottom: 0 }}>{findTeam(teams, redTeamId)?.name} 우세 (+{gold(max)})</span>
          {pointed && <span className="lg-gold__dot" style={{ left: `${x(pointed.min)}%`, top: y(pointed.diff) }} />}
        </div>
        <div className="lg-gold__axis lg-num"><span>{first}분</span><span aria-live="polite">{pointed && <strong>{pointed.min}분 · {describe(pointed)}</strong>}</span><span>{last}분</span></div>
      </div>
      <table className="sr-only"><caption>시각별 골드 차이</caption><tbody>{points.map((point) => <tr key={point.min}><th scope="row">{point.min}분</th><td>{describe(point)}</td></tr>)}</tbody></table>
    </section>
  )
}

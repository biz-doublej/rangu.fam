'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { MarketView } from '@/lib/league/details'
import { formatDateTime } from '@/lib/league/time'
import { MARKET_LABEL, type LeagueRules, type TeamView } from '@/lib/league/types'
import { callLeague } from './client'
import { findTeam, teamStyle } from './team'

const points = (value: number) => `${value.toLocaleString('ko-KR')}P`

function outcome(market: MarketView): string | null {
  const { mine } = market
  if (market.status === 'void') return market.voidReason === 'correction' ? '결과를 고치는 중입니다. 건 포인트는 돌려드렸고, 확정되면 다시 정산합니다.' : '무효가 되어 건 포인트를 모두 돌려드렸습니다.'
  if (market.status !== 'settled' || !mine) return null
  if (mine.optionKey === market.resultKey) return `맞혔습니다. ${points(mine.payout ?? 0)}를 받았습니다.`
  return mine.payout ? '맞힌 사람이 없어 건 포인트를 돌려받았습니다.' : '아쉽게 빗나갔습니다.'
}

/** 예측 하나. 총액을 맞힌 사람들이 건 비율대로 나눈다. */
export function PredictionMarket({ market, teams, rules, loggedIn, balance }: { market: MarketView; teams: TeamView[]; rules: LeagueRules; loggedIn: boolean; balance: number }) {
  const router = useRouter()
  const [choice, setChoice] = useState<string | null>(null)
  const [stake, setStake] = useState(String(Math.min(100, Math.max(balance, rules.points.minStake))))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const total = market.options.reduce((sum, option) => sum + option.stake, 0)
  const canBet = market.isOpen && loggedIn && !market.mine
  const amount = Number(stake)
  const chosen = market.options.find((option) => option.key === choice)
  const expected = chosen && amount > 0 ? Math.floor(((total + amount) * amount) / (chosen.stake + amount)) : null

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const result = await callLeague('predictions', 'POST', { marketId: market.id, optionKey: choice, stake: amount })
    setBusy(false)
    setError(result.error ?? '')
    if (!result.error) router.refresh()
  }
  const message = outcome(market)
  return (
    <form onSubmit={submit} className="lg-market">
      <div className="lg-head" style={{ margin: 0 }}>
        <h3 className="lg-h3" style={{ margin: 0 }}>{MARKET_LABEL[market.kind]}</h3>
        <span className="lg-small lg-muted lg-num">{market.isOpen ? (market.locksAt ? `${formatDateTime(market.locksAt)} 마감` : '경기 시작 때 마감') : market.status === 'settled' ? '정산 완료' : market.status === 'void' ? '무효' : '마감'}</span>
      </div>
      <div className="lg-market__options">
        {market.options.map((option) => {
          const share = total ? option.stake / total : 0
          const selected = (market.mine?.optionKey ?? choice) === option.key
          const team = findTeam(teams, option.key)
          const label = (
            <>
              <span className="lg-market__fill" style={{ width: `${share * 100}%` }} aria-hidden />
              <span>{option.label}{market.resultKey === option.key && <strong> · 정답</strong>}{market.mine?.optionKey === option.key && <span className="lg-small"> · 내 예측 {points(market.mine.stake)}</span>}</span>
              <span className="lg-small lg-num">{(share * 100).toFixed(1)}% · {option.count}명</span>
            </>
          )
          const style = team ? teamStyle(teams, team.id) : undefined
          return canBet
            ? <button key={option.key} type="button" className="lg-market__option" style={style} aria-pressed={selected} onClick={() => setChoice(option.key)}>{label}</button>
            : <div key={option.key} className={`lg-market__option ${selected ? 'is-mine' : ''}`} style={style}>{label}</div>
        })}
      </div>
      {canBet && choice && (
        <div className="lg-actions">
          <label className="lg-actions lg-small">포인트<input className="lg-input lg-num" style={{ width: 110 }} type="number" inputMode="numeric" min={rules.points.minStake} max={balance} step={1} required value={stake} onChange={(event) => setStake(event.target.value)} /></label>
          <button className="lg-btn lg-btn--main lg-btn--sm" disabled={busy}>예측하기</button>
          {expected !== null && <span className="lg-small lg-muted lg-num">지금 기준으로 맞히면 {points(expected)}</span>}
        </div>
      )}
      <span className="lg-small lg-muted lg-num">모인 포인트 {points(total)}{canBet && choice && ' · 한 번 걸면 바꾸거나 취소할 수 없습니다.'}</span>
      {message && <p className="lg-small" style={{ margin: 0 }}>{message}</p>}
      {error && <p role="alert" className="lg-error">{error}</p>}
    </form>
  )
}

export function DailyButton({ joined, claimed, rules }: { joined: boolean; claimed: boolean; rules: LeagueRules }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const claim = async () => {
    setBusy(true)
    const result = await callLeague('points/daily', 'POST')
    setBusy(false)
    setError(result.error ?? '')
    if (!result.error) router.refresh()
  }
  const label = claimed ? '오늘 출석 완료' : joined ? `출석하고 ${rules.points.daily}P 받기` : `참여하고 ${(rules.points.signup + rules.points.daily).toLocaleString('ko-KR')}P 받기`
  return <><button type="button" className="lg-btn lg-btn--main lg-btn--sm" disabled={claimed || busy} onClick={claim}>{label}</button>{error && <span role="alert" className="lg-error">{error}</span>}</>
}

'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { setsToWin } from '@/lib/league/bracket'
import type { MarketView } from '@/lib/league/details'
import { MARKET_KINDS, MARKET_LABEL, type MatchView, type TeamView } from '@/lib/league/types'
import { callLeague } from '@/components/league/client'
import { findTeam } from '@/components/league/team'
import { ActionButton, type Save } from './AdminConsole'

/** 경기 진행과 결과 확정 */
export function MatchControls({ match, teams, save }: { match: MatchView; teams: TeamView[]; save: Save }) {
  const [score, setScore] = useState({ blue: '', red: '' })
  const [forfeit, setForfeit] = useState({ teamId: '', note: '' })
  const setStatus = (status: string) => save(`admin/matches/${match.id}`, 'PATCH', { status })
  const paired = Boolean(match.blueTeamId && match.redTeamId)
  const active = match.status === 'scheduled' || match.status === 'live'
  const recorded = match.games.some((game) => game.winnerTeamId)
  const nextGame = Math.min(match.games.length + 1, match.bestOf)
  const manual = !recorded && (score.blue !== '' || score.red !== '')
  return (
    <div className="lg-stack">
      <div className="lg-actions">
        {match.status === 'scheduled' && paired && <ActionButton label="LIVE로 전환" main confirm={match.supervisor || match.stage === 'event' ? undefined : '관전 운영위원을 적지 않았습니다. 공식 경기는 운영위원이 한 명 이상 관전해야 합니다. 그래도 시작할까요?'} onAction={() => setStatus('live')} />}
        {match.status === 'canceled' && <ActionButton label="예정으로 되돌리기" onAction={() => setStatus('scheduled')} />}
        {match.status === 'live' && match.games.length === 0 && <ActionButton label="예정으로 되돌리기" onAction={() => setStatus('scheduled')} />}
        {match.status === 'live' && (match.isPaused
          ? <ActionButton label="경기 재개" main onAction={() => save(`admin/matches/${match.id}`, 'PATCH', { isPaused: false })} />
          : <ActionButton label="경기 중단" onAction={() => save(`admin/matches/${match.id}`, 'PATCH', { isPaused: true })} />)}
        {match.status === 'live' && match.games.length > 0 && <ActionButton label="재경기" danger confirm="입력한 세트 기록을 모두 지우고 경기를 처음부터 다시 치를까요? 재경기는 운영위원회가 정합니다. 건 예측은 그대로 둡니다." onAction={() => save(`admin/matches/${match.id}/rematch`, 'POST')} />}
        {match.status === 'done' && <ActionButton label="결과 정정" danger confirm="정산한 포인트를 되돌리고 경기를 다시 열까요? 고친 뒤 결과를 확정하면 다시 정산합니다." onAction={() => save(`admin/matches/${match.id}/reopen`, 'POST')} />}
        {active && <ActionButton label="경기 취소" danger confirm="이 경기를 취소할까요? 걸린 포인트는 모두 돌려줍니다." onAction={() => setStatus('canceled')} />}
        <ActionButton label="삭제" danger confirm="이 경기와 세트 기록을 지울까요? 되돌릴 수 없습니다." onAction={() => save(`admin/matches/${match.id}`, 'DELETE')} />
      </div>
      {match.status === 'done' && <WikiDraft matchId={match.id} />}
      {active && paired && (
        <div className="lg-actions">
          {Array.from({ length: nextGame }, (_, index) => index + 1).map((no) => <Link key={no} className="lg-btn lg-btn--sm" href={`/league/admin/matches/${match.id}/games/${no}`}>{no}세트 {match.games.some((game) => game.gameNo === no) ? '고치기' : '입력'}</Link>)}
        </div>
      )}
      {active && paired && (
        <div className="lg-actions">
          {recorded
            ? <span className="lg-num">{findTeam(teams, match.blueTeamId)?.name} {match.scoreBlue} : {match.scoreRed} {findTeam(teams, match.redTeamId)?.name}</span>
            : <span className="lg-actions lg-small lg-muted">세트 기록 없이 확정하려면
                {(['blue', 'red'] as const).map((side) => <label key={side} className="lg-actions" style={{ gap: 4 }}>{findTeam(teams, side === 'blue' ? match.blueTeamId : match.redTeamId)?.name}<input className="lg-input lg-num" style={{ width: 60 }} type="number" min={0} max={setsToWin(match.bestOf)} value={score[side]} onChange={(event) => setScore((value) => ({ ...value, [side]: event.target.value }))} /></label>)}
              </span>}
          <ActionButton label="결과 확정" main confirm="결과를 확정할까요? 예측을 정산하고 순위와 대진에 반영합니다."
            onAction={() => save(`admin/matches/${match.id}/finalize`, 'POST', manual ? { scoreBlue: Number(score.blue || 0), scoreRed: Number(score.red || 0) } : {})} />
        </div>
      )}
      {active && paired && (
        <details className="lg-panel">
          <summary>몰수패 처리</summary>
          <div className="lg-pad lg-stack">
            <p className="lg-small lg-muted" style={{ margin: 0 }}>10분 넘게 늦거나 경기를 포기한 팀에 적용합니다. 상대 팀이 이긴 것으로 기록하고, 걸린 포인트는 모두 돌려줍니다. 사유는 경기 화면에 공개합니다.</p>
            <div className="lg-actions">
              <select className="lg-input" style={{ width: 'auto' }} value={forfeit.teamId} onChange={(event) => setForfeit((value) => ({ ...value, teamId: event.target.value }))} aria-label="몰수패한 팀">
                <option value="">몰수패한 팀</option>
                {[match.blueTeamId!, match.redTeamId!].map((id) => <option key={id} value={id}>{findTeam(teams, id)?.name}</option>)}
              </select>
              <input className="lg-input" style={{ width: 220 }} value={forfeit.note} maxLength={100} onChange={(event) => setForfeit((value) => ({ ...value, note: event.target.value }))} placeholder="사유 (예: 10분 초과 지각)" aria-label="몰수 사유" />
              <ActionButton label="몰수패 확정" danger confirm="이 팀의 몰수패로 경기를 끝낼까요?"
                onAction={async () => (forfeit.teamId ? save(`admin/matches/${match.id}/finalize`, 'POST', { forfeitTeamId: forfeit.teamId, note: forfeit.note }) : '몰수패한 팀을 골라 주세요.')} />
            </div>
          </div>
        </details>
      )}
    </div>
  )
}

/** 위키 문서 초안을 보여준다. 자동으로 저장하지 않으며, 운영진이 확인하고 위키 편집기에 붙여 넣는다. */
function WikiDraft({ matchId }: { matchId: string }) {
  const [draft, setDraft] = useState<{ title: string; content: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const load = async () => {
    const result = await callLeague<{ title: string; content: string }>(`admin/matches/${matchId}/wiki-draft`)
    if (result.error) return result.error
    setDraft({ title: result.title!, content: result.content! })
    return undefined
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft!.content)
      setCopied(true)
      return undefined
    } catch {
      return '복사하지 못했습니다. 아래 내용을 직접 선택해 복사해 주세요.'
    }
  }
  if (!draft) return <div className="lg-actions"><ActionButton label="위키 문서 초안 만들기" onAction={load} /></div>
  return (
    <div className="lg-stack">
      <div className="lg-actions"><strong>{draft.title}</strong><ActionButton label={copied ? '복사했습니다' : '초안 복사'} main onAction={copy} /><a className="lg-btn lg-btn--sm" href={`/wiki/${encodeURIComponent(draft.title)}`} target="_blank" rel="noopener noreferrer">위키 문서 열기</a></div>
      <p className="lg-small lg-muted" style={{ margin: 0 }}>초안을 복사한 뒤 위키 문서를 열어 편집 칸에 붙여 넣고, 내용을 확인해 저장하세요.</p>
      <textarea className="lg-input lg-num" rows={8} readOnly value={draft.content} aria-label="위키 문서 초안" />
    </div>
  )
}

const MARKET_STATE = { open: '열림', locked: '잠김', settled: '정산 완료', void: '무효' }

/** 이 경기의 승부예측을 열고, 기록으로 알 수 없는 결과를 정한다. */
export function MarketControls({ match, markets, save }: { match: MatchView; markets: MarketView[]; save: Save }) {
  const act = (body: unknown) => save(`admin/matches/${match.id}/markets`, 'POST', body)
  const live = markets.filter((market) => market.status !== 'void' || market.voidReason === 'correction')
  const openable = match.status === 'scheduled' && match.blueTeamId && match.redTeamId ? MARKET_KINDS.filter((kind) => !live.some((market) => market.kind === kind) && (kind !== 'score' || match.bestOf > 1)) : []
  if (!markets.length && !openable.length) return null
  return (
    <div className="lg-panel">
      <div className="lg-row"><strong className="grow">승부예측</strong>{openable.map((kind) => <ActionButton key={kind} label={`+ ${MARKET_LABEL[kind]}`} onAction={() => act({ action: 'open', kind })} />)}</div>
      {markets.map((market) => {
        const waiting = market.status === 'locked' || market.status === 'open' || market.voidReason === 'correction'
        const total = market.options.reduce((sum, option) => sum + option.stake, 0)
        const result = market.options.find((option) => option.key === market.resultKey)
        return (
          <div key={market.id} className="lg-row">
            <span className="grow">{MARKET_LABEL[market.kind]}<br /><span className="lg-small lg-muted lg-num">{market.voidReason === 'correction' ? '정정 중, 재정산 대기' : MARKET_STATE[market.status]}{result && ` · ${result.label}`} · {total.toLocaleString('ko-KR')}P</span></span>
            {match.status === 'done' && waiting && market.options.map((option) => <ActionButton key={option.key} label={`${option.label}(으)로 정산`} confirm={`정답을 '${option.label}'(으)로 정산할까요?`} onAction={() => act({ action: 'settle', marketId: market.id, resultKey: option.key })} />)}
            {(waiting || market.status === 'settled') && <ActionButton label="무효" danger confirm="이 예측을 무효로 하고 건 포인트를 모두 돌려줄까요? 되돌릴 수 없습니다." onAction={() => act({ action: 'void', marketId: market.id })} />}
          </div>
        )
      })}
    </div>
  )
}

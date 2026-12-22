'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { CheerView } from '@/lib/league/queries'
import { formatDateTime } from '@/lib/league/time'
import type { TeamView } from '@/lib/league/types'
import { callLeague } from './client'
import { LeagueLogin } from './LeagueShell'
import { TeamMark, findTeam, teamStyle } from './team'

const MAX = 80

export function CheerItem({ teams, cheer }: { teams: TeamView[]; cheer: CheerView }) {
  return (
    <div className="lg-cheer" style={teamStyle(teams, cheer.teamId)}>
      <p>{cheer.body}</p>
      <span className="lg-small lg-muted lg-num">{findTeam(teams, cheer.teamId)?.name} 응원 · {cheer.author} · {formatDateTime(cheer.createdAt)}</span>
    </div>
  )
}

export function CheerWall({ teams, cheers, loggedIn }: { teams: TeamView[]; cheers: CheerView[]; loggedIn: boolean }) {
  const router = useRouter()
  const [teamId, setTeamId] = useState<string | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const length = Array.from(body).length

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const result = await callLeague('cheers', 'POST', { teamId, body })
    setBusy(false)
    setError(result.error ?? '')
    if (result.error) return
    setBody('')
    router.refresh()
  }

  const visible = filter ? cheers.filter((cheer) => cheer.teamId === filter) : cheers
  return (
    <>
      <form onSubmit={submit} className="lg-panel lg-pad lg-stack">
        <div className="lg-pick" role="group" aria-label="응원할 팀">
          {teams.map((team) => (
            <button key={team.id} type="button" style={teamStyle(teams, team.id)} aria-pressed={teamId === team.id} onClick={() => setTeamId(team.id)}>
              <TeamMark teams={teams} teamId={team.id} />{team.name}
            </button>
          ))}
        </div>
        {loggedIn ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="lg-input" value={body} onChange={(event) => setBody(event.target.value)} placeholder="응원이나 도발 한 줄" aria-label="응원 내용" />
            <button className="lg-btn lg-btn--main" disabled={busy || !teamId || !body.trim() || length > MAX}>남기기</button>
          </div>
        ) : (
          <div className="lg-actions"><span className="lg-muted">로그인하면 응원을 남길 수 있습니다.</span><LeagueLogin /></div>
        )}
        {error ? <p role="alert" className="lg-error">{error}</p> : loggedIn && <span className="lg-small lg-muted lg-num">{teamId ? `${length}/${MAX}자` : '먼저 응원할 팀을 고르세요.'}</span>}
      </form>
      <section>
        <div className="lg-head">
          <h2>응원 {visible.length}개</h2>
          <select className="lg-input" style={{ width: 'auto' }} value={filter ?? ''} onChange={(event) => setFilter(event.target.value || null)} aria-label="팀별로 보기">
            <option value="">모든 팀</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </div>
        {visible.length ? <div className="lg-stack">{visible.map((cheer) => <CheerItem key={cheer.id} teams={teams} cheer={cheer} />)}</div> : <p className="lg-empty">아직 응원이 없습니다. 첫 응원을 남겨 보세요.</p>}
      </section>
    </>
  )
}

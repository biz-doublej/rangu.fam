'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { AwardView } from '@/lib/league/details'
import type { PlayerView, TeamView } from '@/lib/league/types'
import { callLeague } from './client'
import { LeagueLogin } from './LeagueShell'
import { TeamMark, teamStyle } from './team'

/** 경기 최고의 선수 투표. 끝나고 24시간 동안 한 사람이 한 표를 갖고, 마감 전에는 바꿀 수 있다. */
export function PogVote({ matchId, teams, candidates, votes, award, myVote, open, deadline, loggedIn }: {
  matchId: string
  teams: TeamView[]
  candidates: PlayerView[]
  votes: Array<{ playerId: string; votes: number }>
  award: AwardView | null
  myVote: string | null
  open: boolean
  deadline: string
  loggedIn: boolean
}) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const count = (playerId: string) => votes.find((vote) => vote.playerId === playerId)?.votes ?? 0
  const vote = async (playerId: string) => {
    setBusy(true)
    const result = await callLeague(`matches/${matchId}/pog`, 'POST', { playerId })
    setBusy(false)
    setError(result.error ?? '')
    if (!result.error) router.refresh()
  }
  const winner = award && candidates.find((player) => player.id === award.playerId)
  if (!open) {
    return winner
      ? <div className="lg-panel lg-row lg-pog" style={teamStyle(teams, winner.teamId)}><TeamMark teams={teams} teamId={winner.teamId} /><span className="lg-display lg-pog__name">{winner.nickname}</span><span className="lg-small lg-muted lg-num">{award.votes}표</span></div>
      : <p className="lg-empty">투표가 없어 POG를 뽑지 않았습니다.</p>
  }
  return (
    <div className="lg-panel lg-pad lg-stack">
      <p className="lg-small lg-muted lg-num" style={{ margin: 0 }}>{deadline}까지 투표할 수 있고, 그 전에는 바꿀 수 있습니다.</p>
      <div className="lg-pick" role="group" aria-label="POG 투표">
        {candidates.map((player) => (
          <button key={player.id} type="button" style={teamStyle(teams, player.teamId)} aria-pressed={myVote === player.id} disabled={!loggedIn || busy} onClick={() => vote(player.id)}>
            <TeamMark teams={teams} teamId={player.teamId} />{player.nickname}<span className="lg-num lg-muted">{count(player.id)}</span>
          </button>
        ))}
      </div>
      {!loggedIn && <div className="lg-actions"><span className="lg-small lg-muted">투표하려면 로그인하세요.</span><LeagueLogin /></div>}
      {error && <p role="alert" className="lg-error">{error}</p>}
    </div>
  )
}

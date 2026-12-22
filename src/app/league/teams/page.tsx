import React from 'react'
import Link from 'next/link'
import type { Metadata } from 'next'
import { NotReady } from '@/components/league/NotReady'
import { TeamMark, teamStyle } from '@/components/league/team'
import { loadLeague } from '@/lib/league/queries'
import { isStaff } from '@/lib/league/types'

export const metadata: Metadata = { title: '팀' }

export default async function LeagueTeamsPage() {
  const bundle = await loadLeague()
  if (!bundle) return <NotReady />
  const { teams, players } = bundle
  return (
    <>
      <h1 className="lg-display lg-h1">팀</h1>
      {teams.length === 0 && <p className="lg-empty">아직 등록된 팀이 없습니다.</p>}
      <div className="lg-teams">
        {teams.map((team) => (
          <Link key={team.id} href={`/league/teams/${team.slug}`} className="lg-panel lg-team" style={teamStyle(teams, team.id)}>
            <div className="lg-teamcell"><TeamMark teams={teams} teamId={team.id} large /><span className="lg-display" style={{ fontSize: '1.5rem' }}>{team.name}</span></div>
            {team.disbandedAt && <p className="lg-small lg-muted" style={{ margin: 0 }}>해체한 팀</p>}
            {team.motto && <p style={{ margin: 0 }}>{team.motto}</p>}
            <p className="lg-small lg-muted" style={{ margin: 0 }}>{players.filter((player) => player.teamId === team.id && player.isActive && !isStaff(player.role)).map((player) => player.nickname).join(', ') || '선수 등록 전'}</p>
          </Link>
        ))}
      </div>
    </>
  )
}

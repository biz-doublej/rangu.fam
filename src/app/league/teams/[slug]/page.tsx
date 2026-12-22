import React from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { MatchCard } from '@/components/league/matches'
import { PlayerCard } from '@/components/league/PlayerCard'
import { TeamMark, teamStyle } from '@/components/league/team'
import { loadLeague, standingsOf } from '@/lib/league/queries'

type Props = { params: { slug: string } }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const team = (await loadLeague())?.teams.find((item) => item.slug === params.slug)
  return team ? { title: team.name, description: team.motto || team.intro || undefined } : {}
}

export default async function LeagueTeamPage({ params }: Props) {
  const bundle = await loadLeague()
  const team = bundle?.teams.find((item) => item.slug === params.slug)
  if (!bundle || !team) notFound()
  const { teams, players, matches } = bundle
  const roster = players.filter((player) => player.teamId === team.id)
  const record = standingsOf(bundle).find((row) => row.teamId === team.id)!
  const schedule = matches.filter((match) => match.blueTeamId === team.id || match.redTeamId === team.id)
  return (
    <>
      <header className="lg-panel lg-teamhead" style={teamStyle(teams, team.id)}>
        <TeamMark teams={teams} teamId={team.id} large />
        <div>
          <h1 className="lg-display">{team.name}</h1>
          {team.motto && <p style={{ margin: '4px 0 0' }}>{team.motto}</p>}
        </div>
      </header>
      {team.intro && <p style={{ margin: 0, maxWidth: '65ch', whiteSpace: 'pre-line' }}>{team.intro}</p>}
      <dl className="lg-facts">
        <div><dt>예선 순위</dt><dd>{record.played ? `${record.rank}위` : '-'}</dd></div>
        <div><dt>예선 전적</dt><dd>{record.wins}승 {record.losses}패</dd></div>
        <div><dt>세트 득실</dt><dd>{record.setDiff > 0 ? `+${record.setDiff}` : record.setDiff}</dd></div>
        <div><dt>승률</dt><dd>{record.winRate === null ? '-' : `${(record.winRate * 100).toFixed(1)}%`}</dd></div>
      </dl>
      <section>
        <div className="lg-head"><h2>로스터</h2></div>
        {roster.length ? <div className="lg-roster">{roster.map((player) => <PlayerCard key={player.id} player={player} />)}</div> : <p className="lg-empty">아직 등록된 선수가 없습니다.</p>}
      </section>
      <section>
        <div className="lg-head"><h2>일정과 결과</h2></div>
        {schedule.length ? <div className="lg-panel">{schedule.map((match) => <MatchCard key={match.id} teams={teams} match={match} href={`/league/matches/${match.id}`} />)}</div> : <p className="lg-empty">아직 등록된 경기가 없습니다.</p>}
      </section>
    </>
  )
}

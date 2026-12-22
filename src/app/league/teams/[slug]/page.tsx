import React from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ChampionIcon } from '@/components/league/GameView'
import { H2HPanel } from '@/components/league/H2HPanel'
import { MatchCard } from '@/components/league/matches'
import { PlayerCard } from '@/components/league/PlayerCard'
import { TeamMark, teamStyle } from '@/components/league/team'
import { loadChampions } from '@/lib/league/ddragon'
import { loadGames, loadHighlights } from '@/lib/league/details'
import { championName, type ChampionData } from '@/lib/league/draft'
import { loadLeague, standingsOf } from '@/lib/league/queries'
import { teamLead } from '@/lib/league/roster'
import { championStats, headToHead, officialMatches, playerTotals, type ChampionCount } from '@/lib/league/stats'

type Props = { params: { slug: string } }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const team = (await loadLeague())?.teams.find((item) => item.slug === params.slug)
  return team ? { title: team.name, description: team.motto || team.intro || undefined } : {}
}

function ChampionList({ title, rows, champions }: { title: string; rows: ChampionCount[]; champions: ChampionData }) {
  return (
    <section>
      <div className="lg-head"><h2>{title}</h2></div>
      {rows.length ? (
        <ol className="lg-panel lg-champlist">
          {rows.map((row) => <li key={row.championKey}><ChampionIcon data={champions} id={row.championKey} /><span>{championName(champions, row.championKey)}</span><span className="lg-num lg-muted">{row.count}회</span></li>)}
        </ol>
      ) : <p className="lg-empty">아직 밴픽 기록이 없습니다.</p>}
    </section>
  )
}

export default async function LeagueTeamPage({ params }: Props) {
  const bundle = await loadLeague()
  const team = bundle?.teams.find((item) => item.slug === params.slug)
  if (!bundle || !team) notFound()
  const { teams, players, matches, season } = bundle
  const roster = players.filter((player) => player.teamId === team.id && player.isActive)
  const lead = teamLead(roster)
  const record = standingsOf(bundle).find((row) => row.teamId === team.id)!
  const [games, highlights, champions] = await Promise.all([loadGames(officialMatches(matches).map((match) => match.id)), loadHighlights(season.id), loadChampions()])
  const { bannedAgainst, picked } = championStats(team.id, games)
  const rivals = headToHead(team.id, teams.filter((item) => item.id !== team.id).map((item) => item.id), matches)
  const schedule = matches.filter((match) => match.blueTeamId === team.id || match.redTeamId === team.id)
  return (
    <>
      <header className="lg-panel lg-teamhead" style={teamStyle(teams, team.id)}>
        <TeamMark teams={teams} teamId={team.id} large />
        <div>
          <h1 className="lg-display">{team.name}</h1>
          {team.disbandedAt && <p className="lg-small" style={{ margin: '4px 0 0' }}>해체한 팀입니다. 치른 경기 기록은 그대로 남습니다.</p>}
          {team.motto && <p style={{ margin: '4px 0 0' }}>{team.motto}</p>}
        </div>
      </header>
      {team.intro && <p style={{ margin: 0, maxWidth: '65ch', whiteSpace: 'pre-line' }}>{team.intro}</p>}
      <dl className="lg-facts">
        <div><dt>정규 리그 순위</dt><dd>{record.played ? `${record.rank}위` : '-'}</dd></div>
        <div><dt>정규 리그 전적</dt><dd>{record.wins}승 {record.losses}패</dd></div>
        <div><dt>세트 득실</dt><dd>{record.setDiff > 0 ? `+${record.setDiff}` : record.setDiff}</dd></div>
        <div><dt>승률</dt><dd>{record.winRate === null ? '-' : `${(record.winRate * 100).toFixed(1)}%`}</dd></div>
        {lead && <div><dt>최종 책임자</dt><dd>{lead.nickname}</dd></div>}
      </dl>
      <section>
        <div className="lg-head"><h2>로스터</h2></div>
        {roster.length ? <div className="lg-roster">{roster.map((player) => {
          const totals = playerTotals(player.id, games)
          const pogs = highlights.awards.filter((award) => award.playerId === player.id).length
          return <PlayerCard key={player.id} player={player}>{totals && <div className="lg-small lg-num">{totals.games}세트 · KDA {totals.kda.toFixed(1)}{pogs > 0 && ` · POG ${pogs}회`}</div>}</PlayerCard>
        })}</div> : <p className="lg-empty">아직 등록된 선수가 없습니다.</p>}
      </section>
      <div className="lg-cols">
        <section>
          <div className="lg-head"><h2>상대 전적</h2></div>
          <H2HPanel teams={teams} teamId={team.id} rows={rivals} />
        </section>
        <div className="lg-stack" style={{ gap: 28, alignContent: 'start' }}>
          <ChampionList title="상대가 많이 밴한 챔피언" rows={bannedAgainst} champions={champions} />
          <ChampionList title="많이 고른 챔피언" rows={picked} champions={champions} />
        </div>
      </div>
      <section>
        <div className="lg-head"><h2>일정과 결과</h2></div>
        {schedule.length ? <div className="lg-panel">{schedule.map((match) => <MatchCard key={match.id} teams={teams} match={match} href={`/league/matches/${match.id}`} />)}</div> : <p className="lg-empty">아직 등록된 경기가 없습니다.</p>}
      </section>
    </>
  )
}

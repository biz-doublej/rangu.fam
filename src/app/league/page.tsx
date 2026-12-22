import React from 'react'
import Link from 'next/link'
import { CheerItem } from '@/components/league/CheerWall'
import { LiveRefresh } from '@/components/league/LiveRefresh'
import { ClipCard } from '@/components/league/clips'
import { StandingsPanel } from '@/components/league/StandingsPanel'
import { FinalResult, MatchCard, MatchHero, matchTitle } from '@/components/league/matches'
import { NotReady } from '@/components/league/NotReady'
import { TeamMark, teamStyle } from '@/components/league/team'
import { computeOverall } from '@/lib/league/standings'
import { loadHighlights } from '@/lib/league/details'
import { featuredMatch, needsPolling } from '@/lib/league/featured'
import { loadCheers, loadLeague, standingsOf } from '@/lib/league/queries'

export default async function LeagueHomePage() {
  const bundle = await loadLeague()
  if (!bundle) return <NotReady />
  const { teams, players, matches, season } = bundle
  const featured = featuredMatch(matches)
  const standings = standingsOf(bundle)
  const hasEvents = matches.some((match) => match.stage === 'event' && match.status === 'done')
  const upcoming = matches.filter((match) => match.status === 'scheduled' && match.id !== featured?.id).slice(0, 3)
  const [cheers, highlights] = await Promise.all([loadCheers(season.id, 5), loadHighlights(season.id)])
  const award = highlights.awards[0]
  const pog = award && players.find((player) => player.id === award.playerId)
  const pogMatch = award && matches.find((match) => match.id === award.matchId)
  const clips = highlights.clips.slice(0, 3)
  return (
    <>
      <LiveRefresh enabled={needsPolling(matches)} />
      <h1 className="sr-only">{season.name}</h1>
      <FinalResult bundle={bundle} />
      {featured
        ? <MatchHero teams={teams} match={featured} heading={<strong>{featured.status === 'done' ? '최근 경기' : '다음 경기'}</strong>} />
        : <p className="lg-empty">아직 등록된 경기가 없습니다.</p>}
      <div className="lg-cols">
        <section>
          <div className="lg-head"><h2>순위</h2></div>
          <StandingsPanel teams={teams} standings={standings} overall={hasEvents ? computeOverall(standings, matches, season.rules) : null} eventPointsWin={season.rules.eventPointsWin} />
        </section>
        <section>
          <div className="lg-head"><h2>이어지는 경기</h2><Link className="lg-link" href="/league/matches">전체 일정</Link></div>
          {upcoming.length ? <div className="lg-panel">{upcoming.map((match) => <MatchCard key={match.id} teams={teams} match={match} href={`/league/matches/${match.id}`} />)}</div> : <p className="lg-empty">남은 경기가 없습니다.</p>}
        </section>
      </div>
      {pog && pogMatch && (
        <section>
          <div className="lg-head"><h2>최근 POG</h2></div>
          <Link href={`/league/matches/${pogMatch.id}`} className="lg-panel lg-row lg-pog" style={teamStyle(teams, pog.teamId)}><TeamMark teams={teams} teamId={pog.teamId} /><span className="lg-display lg-pog__name">{pog.nickname}</span><span className="lg-small lg-muted lg-num">{matchTitle(pogMatch)} · {award.votes}표</span></Link>
        </section>
      )}
      {clips.length > 0 && <section><div className="lg-head"><h2>최근 클립</h2><Link className="lg-link" href="/league/clips">전체 클립</Link></div><div className="lg-clips">{clips.map((clip) => <ClipCard key={clip.id} clip={clip} players={players} />)}</div></section>}
      <section>
        <div className="lg-head"><h2>최근 응원</h2><Link className="lg-link" href="/league/board">응원 남기기</Link></div>
        {cheers.length ? <div className="lg-stack">{cheers.map((cheer) => <CheerItem key={cheer.id} teams={teams} cheer={cheer} />)}</div> : <p className="lg-empty">아직 응원이 없습니다. 첫 응원을 남겨 보세요.</p>}
      </section>
    </>
  )
}

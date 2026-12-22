import React from 'react'
import Link from 'next/link'
import { CheerItem } from '@/components/league/CheerWall'
import { LiveRefresh } from '@/components/league/LiveRefresh'
import { MatchCard, MatchHero, StandingsTable } from '@/components/league/matches'
import { NotReady } from '@/components/league/NotReady'
import { featuredMatch, needsPolling } from '@/lib/league/featured'
import { loadCheers, loadLeague, standingsOf } from '@/lib/league/queries'

export default async function LeagueHomePage() {
  const bundle = await loadLeague()
  if (!bundle) return <NotReady />
  const { teams, matches, season } = bundle
  const featured = featuredMatch(matches)
  const upcoming = matches.filter((match) => match.status === 'scheduled' && match.id !== featured?.id).slice(0, 3)
  const cheers = await loadCheers(season.id, 5)
  return (
    <>
      <LiveRefresh enabled={needsPolling(matches)} />
      <h1 className="sr-only">{season.name}</h1>
      {featured
        ? <MatchHero teams={teams} match={featured} heading={<strong>{featured.status === 'done' ? '최근 경기' : '다음 경기'}</strong>} />
        : <p className="lg-empty">아직 등록된 경기가 없습니다.</p>}
      <div className="lg-cols">
        <section>
          <div className="lg-head"><h2>순위</h2></div>
          <StandingsTable teams={teams} standings={standingsOf(bundle)} />
        </section>
        <section>
          <div className="lg-head"><h2>이어지는 경기</h2><Link className="lg-link" href="/league/matches">전체 일정</Link></div>
          {upcoming.length ? <div className="lg-panel">{upcoming.map((match) => <MatchCard key={match.id} teams={teams} match={match} />)}</div> : <p className="lg-empty">남은 경기가 없습니다.</p>}
        </section>
      </div>
      <section>
        <div className="lg-head"><h2>최근 응원</h2><Link className="lg-link" href="/league/board">응원 남기기</Link></div>
        {cheers.length ? <div className="lg-stack">{cheers.map((cheer) => <CheerItem key={cheer.id} teams={teams} cheer={cheer} />)}</div> : <p className="lg-empty">아직 응원이 없습니다. 첫 응원을 남겨 보세요.</p>}
      </section>
    </>
  )
}

import React from 'react'
import type { Metadata } from 'next'
import { LiveRefresh } from '@/components/league/LiveRefresh'
import { Bracket, MatchCard } from '@/components/league/matches'
import { NotReady } from '@/components/league/NotReady'
import { needsPolling } from '@/lib/league/featured'
import { loadLeague, standingsOf } from '@/lib/league/queries'

export const metadata: Metadata = { title: '경기' }

export default async function LeagueMatchesPage() {
  const bundle = await loadLeague()
  if (!bundle) return <NotReady />
  const { teams, matches } = bundle
  const list = (stage: 'regular' | 'event') => {
    const items = matches.filter((match) => match.stage === stage)
    return items.length ? <div className="lg-panel">{items.map((match) => <MatchCard key={match.id} teams={teams} match={match} href={`/league/matches/${match.id}`} />)}</div> : null
  }
  const events = list('event')
  return (
    <>
      <LiveRefresh enabled={needsPolling(matches)} />
      <h1 className="lg-display lg-h1">경기</h1>
      <section>
        <div className="lg-head"><h2>플레이오프</h2></div>
        <Bracket bundle={bundle} standings={standingsOf(bundle)} linkTo={(match) => `/league/matches/${match.id}`} />
      </section>
      <section>
        <div className="lg-head"><h2>예선</h2></div>
        {list('regular') ?? <p className="lg-empty">아직 예선 일정이 없습니다.</p>}
      </section>
      {events && <section><div className="lg-head"><h2>이벤트 경기</h2></div>{events}</section>}
    </>
  )
}

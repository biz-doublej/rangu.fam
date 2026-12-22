import React from 'react'
import type { Metadata } from 'next'
import { ClipCard } from '@/components/league/clips'
import { NotReady } from '@/components/league/NotReady'
import { loadHighlights } from '@/lib/league/details'
import { loadLeague } from '@/lib/league/queries'
import { matchTitle } from '@/lib/league/types'

export const metadata: Metadata = { title: '클립' }

export default async function LeagueClipsPage() {
  const bundle = await loadLeague()
  if (!bundle) return <NotReady />
  const { matches, players, season } = bundle
  const { clips } = await loadHighlights(season.id)
  const groups = [
    ...matches.map((match) => ({ key: match.id, title: matchTitle(match), items: clips.filter((clip) => clip.matchId === match.id) })).reverse(),
    { key: 'etc', title: '그 밖의 클립', items: clips.filter((clip) => !clip.matchId) },
  ].filter((group) => group.items.length > 0)
  return (
    <>
      <h1 className="lg-display lg-h1">클립</h1>
      {groups.length === 0 && <p className="lg-empty">아직 등록된 클립이 없습니다.</p>}
      {groups.map((group) => (
        <section key={group.key}>
          <div className="lg-head"><h2>{group.title}</h2></div>
          <div className="lg-clips">{group.items.map((clip) => <ClipCard key={clip.id} clip={clip} players={players} />)}</div>
        </section>
      ))}
    </>
  )
}

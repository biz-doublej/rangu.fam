import React from 'react'
import type { Metadata } from 'next'
import { CheerWall } from '@/components/league/CheerWall'
import { NotReady } from '@/components/league/NotReady'
import { getLeagueViewer } from '@/lib/league/auth'
import { loadCheers, loadLeague } from '@/lib/league/queries'

export const metadata: Metadata = { title: '응원' }

export default async function LeagueBoardPage() {
  const bundle = await loadLeague()
  if (!bundle) return <NotReady />
  const [cheers, viewer] = await Promise.all([loadCheers(bundle.season.id, 100), getLeagueViewer(bundle.season.id)])
  return (
    <>
      <h1 className="lg-display lg-h1">응원</h1>
      <CheerWall teams={bundle.teams} cheers={cheers} loggedIn={Boolean(viewer)} />
    </>
  )
}

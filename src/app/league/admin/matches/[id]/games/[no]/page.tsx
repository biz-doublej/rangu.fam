import React from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { GameForm } from '@/components/league/admin/GameForm'
import { matchTitle } from '@/components/league/matches'
import { findTeam } from '@/components/league/team'
import { getLeagueViewer } from '@/lib/league/auth'
import { loadChampions } from '@/lib/league/ddragon'
import { readGames, readMatchSeason } from '@/lib/league/details'
import { readBundle } from '@/lib/league/queries'
import { isUuid } from '@/lib/league/validate'

export const metadata: Metadata = { title: '세트 입력', robots: { index: false } }

export default async function LeagueGameEntryPage({ params }: { params: { id: string; no: string } }) {
  const seasonId = isUuid(params.id) ? await readMatchSeason(params.id) : null
  const viewer = await getLeagueViewer(seasonId)
  if (!viewer?.isAdmin) return <p className="lg-empty">대회 운영진만 볼 수 있습니다.</p>
  const [bundle, games, champions] = await Promise.all([seasonId ? readBundle(seasonId) : null, seasonId ? readGames([params.id]) : [], loadChampions()])
  const match = bundle?.matches.find((item) => item.id === params.id)
  const gameNo = Number(params.no)
  if (!bundle || !match || !Number.isInteger(gameNo) || gameNo < 1 || gameNo > match.bestOf) notFound()
  const { blueTeamId, redTeamId } = match
  const closed = match.status === 'done' ? '끝난 경기입니다. 관리 화면에서 결과 정정을 먼저 눌러 주세요.' : match.status === 'canceled' ? '취소된 경기입니다.' : !blueTeamId || !redTeamId ? '두 팀이 정해진 뒤에 입력할 수 있습니다.' : null
  return (
    <>
      <div className="lg-stack">
        <Link className="lg-link" href="/league/admin">← 대회 관리</Link>
        <h1 className="lg-display lg-h1">{matchTitle(match)} {gameNo}세트</h1>
        <span className="lg-muted">{findTeam(bundle.teams, blueTeamId)?.name ?? '미정'} vs {findTeam(bundle.teams, redTeamId)?.name ?? '미정'}</span>
      </div>
      {closed || !blueTeamId || !redTeamId
        ? <p className="lg-empty">{closed}</p>
        : <GameForm match={{ ...match, blueTeamId, redTeamId }} gameNo={gameNo} teams={bundle.teams} players={bundle.players} game={games.find((item) => item.gameNo === gameNo) ?? null} champions={champions} />}
    </>
  )
}

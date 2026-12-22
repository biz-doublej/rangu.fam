import React from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ClipCard } from '@/components/league/clips'
import { GameTabs } from '@/components/league/GameView'
import { H2HPanel } from '@/components/league/H2HPanel'
import { LiveRefresh } from '@/components/league/LiveRefresh'
import { MatchHero, matchTitle } from '@/components/league/matches'
import { PogVote } from '@/components/league/PogVote'
import { PredictionMarket } from '@/components/league/PredictionMarket'
import { findTeam } from '@/components/league/team'
import { getLeagueViewer } from '@/lib/league/auth'
import { loadChampions } from '@/lib/league/ddragon'
import { loadGames, loadHighlights, loadMarkets, readMyPogVote, readWallet } from '@/lib/league/details'
import { pogDeadline } from '@/lib/league/pog'
import { loadLeague } from '@/lib/league/queries'
import { headToHead } from '@/lib/league/stats'
import { formatDateTime } from '@/lib/league/time'
import { isStaff } from '@/lib/league/types'

type Props = { params: { id: string } }

async function findMatch(id: string) {
  const bundle = await loadLeague()
  const match = bundle?.matches.find((item) => item.id === id)
  return bundle && match ? { bundle, match } : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await findMatch(params.id)
  if (!found) return {}
  const { match, bundle: { teams, season } } = found
  const versus = [match.blueTeamId, match.redTeamId].map((id) => findTeam(teams, id)?.name ?? '미정').join(match.status === 'done' && match.outcome !== 'walkover' ? ` ${match.scoreBlue}:${match.scoreRed} ` : ' vs ')
  const description = `${matchTitle(match)}${match.scheduledAt ? `, ${formatDateTime(match.scheduledAt)}` : ''}`
  return { title: versus, description, openGraph: { title: `${versus} | ${season.name}`, description, siteName: season.name, type: 'website', locale: 'ko_KR' } }
}

export default async function LeagueMatchPage({ params }: Props) {
  const found = await findMatch(params.id)
  if (!found) notFound()
  const { match, bundle: { teams, players, matches, season } } = found
  const viewer = await getLeagueViewer(season.id)
  const [games, highlights, allMarkets, champions, myVote, wallet] = await Promise.all([
    loadGames([match.id]), loadHighlights(season.id), loadMarkets(season.id, viewer?.id ?? null), loadChampions(),
    viewer ? readMyPogVote(match.id, viewer.id) : null, viewer ? readWallet(season.id, viewer.id) : null,
  ])
  const markets = allMarkets.filter((market) => market.matchId === match.id && !(market.status === 'void' && market.voidReason === 'canceled' && !market.mine))
  const clips = highlights.clips.filter((clip) => clip.matchId === match.id)
  const played = new Set(games.flatMap((game) => game.stats.map((line) => line.playerId)))
  const candidates = players.filter((player) => !isStaff(player.role) && (played.size ? played.has(player.id) : player.isActive && (player.teamId === match.blueTeamId || player.teamId === match.redTeamId)))
    .sort((a, b) => Number(b.teamId === match.blueTeamId) - Number(a.teamId === match.blueTeamId))
  // 끝난 경기는 결과가 먼저다. 상대 전적은 경기 전과 진행 중에만 보여준다
  const rivals = match.blueTeamId && match.redTeamId && match.status !== 'done' ? headToHead(match.blueTeamId, [match.redTeamId], matches).filter((row) => row.wins + row.losses > 0) : []
  const deadline = match.status === 'done' && !match.outcome && match.finalizedAt ? pogDeadline(match.finalizedAt) : null
  return (
    <>
      <LiveRefresh enabled={match.status === 'live' || match.status === 'scheduled'} />
      <h1 className="sr-only">{matchTitle(match)}</h1>
      <MatchHero teams={teams} match={match} />
      {rivals.length > 0 && <section><div className="lg-head"><h2>상대 전적</h2></div><H2HPanel teams={teams} teamId={match.blueTeamId!} rows={rivals} /></section>}
      {(games.length > 0 || (match.status === 'done' && !match.outcome) || match.status === 'live') && <section><div className="lg-head"><h2>세트</h2></div><GameTabs games={games} teams={teams} players={players} champions={champions} /></section>}
      {deadline && candidates.length > 0 && (
        <section>
          <div className="lg-head"><h2>POG</h2></div>
          <PogVote matchId={match.id} teams={teams} candidates={candidates} votes={highlights.pogVotes.filter((vote) => vote.matchId === match.id)}
            award={highlights.awards.find((award) => award.matchId === match.id) ?? null} myVote={myVote} open={new Date() < deadline} deadline={formatDateTime(deadline)} loggedIn={Boolean(viewer)} />
        </section>
      )}
      {markets.length > 0 && (
        <section>
          <div className="lg-head"><h2>승부예측</h2><a className="lg-link" href="/league/predict">내 포인트</a></div>
          <div className="lg-panel">{markets.map((market) => <PredictionMarket key={market.id} market={market} teams={teams} rules={season.rules} loggedIn={Boolean(viewer)} balance={wallet?.joined ? wallet.balance : season.rules.points.signup} />)}</div>
        </section>
      )}
      {clips.length > 0 && <section><div className="lg-head"><h2>클립</h2></div><div className="lg-clips">{clips.map((clip) => <ClipCard key={clip.id} clip={clip} players={players} />)}</div></section>}
    </>
  )
}

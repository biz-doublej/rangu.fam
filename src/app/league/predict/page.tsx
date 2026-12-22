import React from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { LeagueLogin } from '@/components/league/LeagueShell'
import { LiveRefresh } from '@/components/league/LiveRefresh'
import { matchTitle } from '@/components/league/matches'
import { NotReady } from '@/components/league/NotReady'
import { DailyButton, PredictionMarket } from '@/components/league/PredictionMarket'
import { findTeam } from '@/components/league/team'
import { getLeagueViewer } from '@/lib/league/auth'
import { loadMarkets, loadRanking, readWallet, type MarketView } from '@/lib/league/details'
import { loadLeague } from '@/lib/league/queries'
import { formatDateTime } from '@/lib/league/time'

export const metadata: Metadata = { title: '승부예측' }

const REASON_LABEL: Record<string, string> = { signup: '첫 참여', daily: '출석', stake: '예측 참여', payout: '적중', refund: '환불·정정', admin: '운영진 조정' }

export default async function LeaguePredictPage() {
  const bundle = await loadLeague()
  if (!bundle) return <NotReady />
  const { teams, matches, season } = bundle
  const viewer = await getLeagueViewer(season.id)
  const [markets, ranking, wallet] = await Promise.all([loadMarkets(season.id, viewer?.id ?? null), loadRanking(season.id), viewer ? readWallet(season.id, viewer.id) : null])
  const balance = wallet?.joined ? wallet.balance : season.rules.points.signup
  const groups = (items: MarketView[]) => matches.map((match) => ({ match, items: items.filter((market) => market.matchId === match.id) })).filter((group) => group.items.length > 0)
  const open = groups(markets.filter((market) => market.isOpen))
  const mine = groups(markets.filter((market) => !market.isOpen && market.mine)).reverse()
  const name = (matchId: string | null) => {
    const match = matches.find((item) => item.id === matchId)
    return match ? matchTitle(match) : null
  }
  const list = (items: ReturnType<typeof groups>) => items.map(({ match, items: group }) => (
    <div key={match.id} className="lg-panel">
      <div className="lg-market__match"><Link href={`/league/matches/${match.id}`}><strong>{findTeam(teams, match.blueTeamId)?.name ?? '미정'} vs {findTeam(teams, match.redTeamId)?.name ?? '미정'}</strong></Link><span className="lg-small lg-muted">{matchTitle(match)}</span></div>
      {group.map((market) => <PredictionMarket key={market.id} market={market} teams={teams} rules={season.rules} loggedIn={Boolean(viewer)} balance={balance} />)}
    </div>
  ))
  return (
    <>
      <LiveRefresh enabled={open.length > 0 || matches.some((match) => match.status === 'live')} />
      <div className="lg-stack">
        <h1 className="lg-display lg-h1">승부예측</h1>
        <p className="lg-small lg-muted" style={{ margin: 0 }}>포인트는 이 사이트에서 재미로만 씁니다. 충전할 수 없고, 현금이나 상품으로 바꿀 수 없습니다.</p>
      </div>
      <div className="lg-panel lg-pad lg-actions">
        {wallet
          ? <><span>내 포인트 <strong className="lg-num" style={{ fontSize: '1.25rem' }}>{wallet.balance.toLocaleString('ko-KR')}P</strong></span>{season.status !== 'done' && <DailyButton joined={wallet.joined} claimed={wallet.claimedToday} rules={season.rules} />}</>
          : <><span>로그인하면 {season.rules.points.signup.toLocaleString('ko-KR')}P로 시작합니다.</span><LeagueLogin /></>}
      </div>
      <div className="lg-cols">
        <div className="lg-stack" style={{ gap: 36, alignContent: 'start' }}>
          <section>
            <div className="lg-head"><h2>열린 예측</h2></div>
            {open.length ? <div className="lg-stack">{list(open)}</div> : <p className="lg-empty">지금 참여할 수 있는 예측이 없습니다.</p>}
          </section>
          {mine.length > 0 && <section><div className="lg-head"><h2>내가 참여한 예측</h2></div><div className="lg-stack">{list(mine)}</div></section>}
        </div>
        <div className="lg-stack" style={{ gap: 36, alignContent: 'start' }}>
          <section>
            <div className="lg-head"><h2>포인트 순위</h2></div>
            {ranking.length ? (
              <div className="lg-panel"><table className="lg-table"><tbody>
                {ranking.map((row) => (
                  <tr key={row.userId} className={row.userId === viewer?.id ? 'is-me' : undefined}><td className="l">{1 + ranking.filter((other) => other.balance > row.balance).length}</td><td className="l lg-table__team"><span className="lg-teamcell"><span>{row.name}</span></span></td><td>{row.balance.toLocaleString('ko-KR')}P</td></tr>
                ))}
              </tbody></table></div>
            ) : <p className="lg-empty">아직 참여한 사람이 없습니다.</p>}
          </section>
          {wallet && wallet.ledger.length > 0 && (
            <section>
              <div className="lg-head"><h2>내 포인트 내역</h2></div>
              <div className="lg-panel">
                {wallet.ledger.map((row) => (
                  <div key={row.id} className="lg-row lg-num"><span className="grow">{REASON_LABEL[row.reason] ?? row.reason}{name(row.matchId) && <span className="lg-muted"> · {name(row.matchId)}</span>}<br /><span className="lg-small lg-muted">{formatDateTime(row.createdAt)}</span></span><strong>{row.delta > 0 ? '+' : ''}{row.delta.toLocaleString('ko-KR')}P</strong></div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  )
}

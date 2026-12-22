import React from 'react'
import type { Metadata } from 'next'
import { LeagueShell } from '@/components/league/LeagueShell'
import { matchTitle } from '@/components/league/matches'
import { findTeam, teamTokensCss } from '@/components/league/team'
import { getLeagueViewer } from '@/lib/league/auth'
import { featuredMatch } from '@/lib/league/featured'
import { loadLeague } from '@/lib/league/queries'
import { formatDateTime } from '@/lib/league/time'
import './league.css'

export const dynamic = 'force-dynamic'

const DEFAULT_TITLE = '이랑 LoL 3파전'
const COLOR_BOOTSTRAP = `try{document.documentElement.dataset.leagueColor=localStorage.getItem('irang-league-color')==='light'?'light':'dark'}catch(e){}`

export async function generateMetadata(): Promise<Metadata> {
  const bundle = await loadLeague()
  const site = bundle?.season.name ?? DEFAULT_TITLE
  const next = bundle && featuredMatch(bundle.matches)
  const blue = bundle && next ? findTeam(bundle.teams, next.blueTeamId) : null
  const red = bundle && next ? findTeam(bundle.teams, next.redTeamId) : null
  // 링크를 공유했을 때 다음 경기가 바로 보이게 한다
  const ogTitle = next && next.status !== 'done' && blue && red ? `${blue.name} vs ${red.name} | ${site}` : site
  const description = next && next.status !== 'done' && blue && red
    ? `${matchTitle(next)}${next.scheduledAt ? `, ${formatDateTime(next.scheduledAt)}` : ''}. 일정과 결과, 순위를 확인하세요.`
    : '친구 모임 세 팀이 겨루는 LoL 대항전의 일정과 결과, 순위.'
  return {
    title: { default: site, template: `%s | ${site}` },
    description,
    icons: { icon: '/irang_icon.png', shortcut: '/irang_icon.png', apple: '/irang_icon.png' },
    openGraph: { title: ogTitle, description, siteName: site, type: 'website', locale: 'ko_KR' },
    twitter: { card: 'summary', title: ogTitle, description },
  }
}

export default async function LeagueLayout({ children }: { children: React.ReactNode }) {
  const bundle = await loadLeague()
  const viewer = await getLeagueViewer(bundle?.season.id ?? null)
  return (
    <div className="lg">
      <script dangerouslySetInnerHTML={{ __html: COLOR_BOOTSTRAP }} />
      <style dangerouslySetInnerHTML={{ __html: teamTokensCss(bundle?.teams ?? []) }} />
      <LeagueShell title={bundle?.season.name ?? DEFAULT_TITLE} viewer={viewer}>{children}</LeagueShell>
    </div>
  )
}

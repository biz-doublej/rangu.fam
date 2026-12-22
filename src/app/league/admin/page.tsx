import React from 'react'
import type { Metadata } from 'next'
import { AdminConsole } from '@/components/league/admin/AdminConsole'
import { LeagueLogin } from '@/components/league/LeagueShell'
import { listSeasons } from '@/lib/league/admin'
import { getLeagueViewer } from '@/lib/league/auth'
import { isMissingTable } from '@/lib/league/http'
import { readCurrentSeasonId } from '@/lib/league/queries'

export const metadata: Metadata = { title: '대회 관리', robots: { index: false } }

export default async function LeagueAdminPage() {
  try {
    const currentId = await readCurrentSeasonId()
    const viewer = await getLeagueViewer(currentId)
    if (!viewer) return <section className="lg-empty lg-actions"><span>대회 운영진만 볼 수 있습니다.</span><LeagueLogin /></section>
    if (!viewer.isAdmin) return <p className="lg-empty">대회 운영진만 볼 수 있습니다.</p>
    // 시즌별 운영진은 지금 시즌만, 위키 관리자는 준비 중 시즌까지 본다
    const seasons = (await listSeasons()).filter((season) => viewer.isSiteAdmin || season.id === currentId)
    return <AdminConsole seasons={seasons} initialSeasonId={currentId ?? seasons[seasons.length - 1]?.id ?? null} isSiteAdmin={viewer.isSiteAdmin} />
  } catch (error) {
    if (isMissingTable(error)) return <p className="lg-empty">대회 테이블이 아직 없습니다. 마이그레이션 0003_league.sql 을 먼저 적용해 주세요.</p>
    throw error
  }
}

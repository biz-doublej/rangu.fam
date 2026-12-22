'use client'

import React, { useState } from 'react'
import type { OverallRow, StandingRow } from '@/lib/league/standings'
import type { TeamView } from '@/lib/league/types'
import { OverallTable, StandingsTable } from './matches'

/** 정규 리그 순위와 종합 순위를 나란히 두되 섞지 않는다. 이벤트 경기가 없으면 정규 리그 순위만 보여준다. */
export function StandingsPanel({ teams, standings, overall, eventPointsWin }: { teams: TeamView[]; standings: StandingRow[]; overall: OverallRow[] | null; eventPointsWin: number }) {
  const [tab, setTab] = useState<'league' | 'overall'>('league')
  if (!overall) return <StandingsTable teams={teams} standings={standings} />
  return (
    <div className="lg-stack">
      <div className="lg-actions" role="group" aria-label="순위 종류">
        {([['league', '정규 리그 순위'], ['overall', '종합 순위']] as const).map(([key, label]) => <button key={key} type="button" className={`lg-btn lg-btn--sm ${tab === key ? 'lg-btn--main' : ''}`} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      {tab === 'league' ? <StandingsTable teams={teams} standings={standings} /> : <OverallTable teams={teams} rows={overall} pointsWin={eventPointsWin} />}
    </div>
  )
}

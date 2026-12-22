import React from 'react'
import type { HeadToHead } from '@/lib/league/stats'
import type { TeamView } from '@/lib/league/types'
import { TeamMark, findTeam, teamStyle } from './team'

/** 상대 전적. 막대는 이긴 경기의 비율이다. */
export function H2HPanel({ teams, teamId, rows }: { teams: TeamView[]; teamId: string; rows: HeadToHead[] }) {
  return (
    <div className="lg-panel">
      {rows.map((row) => {
        const played = row.wins + row.losses
        return (
          <div key={row.opponentId} className="lg-h2h">
            <div className="lg-h2h__teams">
              <span className="lg-teamcell"><TeamMark teams={teams} teamId={teamId} /><span>{findTeam(teams, teamId)?.name}</span></span>
              <strong className="lg-num" style={{ fontSize: '1.125rem' }}>{row.wins} : {row.losses}</strong>
              <span className="lg-teamcell lg-h2h__right"><TeamMark teams={teams} teamId={row.opponentId} /><span>{findTeam(teams, row.opponentId)?.name}</span></span>
            </div>
            {played > 0 && (
              <div className="lg-h2h__bar" aria-hidden>
                {row.wins > 0 && <span style={{ ...teamStyle(teams, teamId), flex: row.wins }} />}
                {row.losses > 0 && <span style={{ ...teamStyle(teams, row.opponentId), flex: row.losses }} />}
              </div>
            )}
            <span className="lg-small lg-muted lg-num">{played ? `세트 ${row.setsWon} : ${row.setsLost}` : '아직 맞붙지 않았습니다.'}</span>
          </div>
        )
      })}
    </div>
  )
}

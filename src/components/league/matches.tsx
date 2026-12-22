import React from 'react'
import Link from 'next/link'
import { planBracket } from '@/lib/league/bracket'
import type { OverallRow, StandingRow } from '@/lib/league/standings'
import { formatDate, formatTime } from '@/lib/league/time'
import { STATUS_LABEL, TIEBREAKER_LABEL, matchTitle, type LeagueBundle, type MatchView, type TeamView } from '@/lib/league/types'
import { TeamMark, findTeam, teamColor, teamStyle } from './team'

export { matchTitle }

function sideName(teams: TeamView[], match: MatchView, side: 'blue' | 'red') {
  const team = findTeam(teams, side === 'blue' ? match.blueTeamId : match.redTeamId)
  if (team) return team.name
  if (match.stage === 'semi') return side === 'blue' ? '예선 2위' : '예선 3위'
  if (match.stage === 'final') return side === 'blue' ? '예선 1위' : '플레이오프 승자'
  return '미정'
}

/** 다음 경기나 진행 중 경기를 보여주는 대진판 */
export function MatchHero({ teams, match, heading, children }: { teams: TeamView[]; match: MatchView; heading?: React.ReactNode; children?: React.ReactNode }) {
  const style = { '--blue': teamColor(teams, match.blueTeamId), '--red': teamColor(teams, match.redTeamId) } as React.CSSProperties
  const scored = match.status === 'live' || match.status === 'done'
  return (
    <section className="lg-hero" style={style}>
      <div className="lg-hero__meta">
        {match.status === 'live' ? <span className="lg-live">LIVE</span> : heading}
        <span>{matchTitle(match)}</span>
        <span>Bo{match.bestOf}</span>
        {match.scheduledAt && scored && <span className="lg-num">{formatDate(match.scheduledAt)} {formatTime(match.scheduledAt)}</span>}
        {match.status === 'canceled' && <strong>취소된 경기</strong>}
      </div>
      <div className="lg-hero__versus">
        <div className="lg-hero__team">
          <TeamMark teams={teams} teamId={match.blueTeamId} large />
          <span className="lg-display lg-hero__name">{sideName(teams, match, 'blue')}</span>
        </div>
        <div className="lg-hero__center lg-num">
          {scored
            ? <div className="lg-hero__time" aria-label={`${match.scoreBlue} 대 ${match.scoreRed}`}>{match.scoreBlue} : {match.scoreRed}</div>
            : match.scheduledAt
              ? <><div className="lg-hero__time">{formatTime(match.scheduledAt)}</div><div className="lg-small">{formatDate(match.scheduledAt)}</div></>
              : <div className="lg-small">일정 미정</div>}
        </div>
        <div className="lg-hero__team lg-hero__team--red">
          <TeamMark teams={teams} teamId={match.redTeamId} large />
          <span className="lg-display lg-hero__name">{sideName(teams, match, 'red')}</span>
        </div>
      </div>
      {(match.streamUrl || match.discordUrl || children) && (
        <div className="lg-hero__foot">
          {match.streamUrl && <a className="lg-btn lg-btn--main" href={match.streamUrl} target="_blank" rel="noopener noreferrer">중계 보기</a>}
          {match.discordUrl && <a className="lg-btn" href={match.discordUrl} target="_blank" rel="noopener noreferrer">디스코드 참여</a>}
          {children}
        </div>
      )}
    </section>
  )
}

export function MatchCard({ teams, match, href }: { teams: TeamView[]; match: MatchView; href?: string }) {
  const scored = match.status === 'live' || match.status === 'done'
  const side = (key: 'blue' | 'red') => {
    const teamId = key === 'blue' ? match.blueTeamId : match.redTeamId
    const lost = match.status === 'done' && match.winnerTeamId !== teamId
    return (
      <div className={`lg-match__side ${lost ? 'is-loser' : ''}`}>
        <TeamMark teams={teams} teamId={teamId} />
        <span>{sideName(teams, match, key)}</span>
        {scored && <b className="lg-num">{key === 'blue' ? match.scoreBlue : match.scoreRed}</b>}
      </div>
    )
  }
  const body = (
    <>
      <div className="lg-small">
        <div>{matchTitle(match)}</div>
        <div className="lg-muted lg-num">{match.scheduledAt ? <>{formatDate(match.scheduledAt)}<br />{formatTime(match.scheduledAt)}</> : '일정 미정'}</div>
      </div>
      <div className="lg-match__sides">{side('blue')}{side('red')}</div>
      <div className="lg-match__status">{match.status === 'live' ? <span className="lg-live">LIVE</span> : STATUS_LABEL[match.status]}<br />Bo{match.bestOf}</div>
    </>
  )
  return href ? <Link href={href} className="lg-match">{body}</Link> : <div className="lg-match">{body}</div>
}

export function StandingsTable({ teams, standings }: { teams: TeamView[]; standings: StandingRow[] }) {
  const started = standings.some((row) => row.played > 0)
  const breakers = Array.from(new Set(standings.flatMap((row) => (row.decidedBy ? [TIEBREAKER_LABEL[row.decidedBy]] : []))))
  return (
    <div className="lg-panel">
      <table className="lg-table">
        <thead>
          <tr><th className="l">순위</th><th className="l">팀</th><th>승</th><th>패</th><th className="lg-wide">득실</th><th className="lg-wide">승률</th><th>연속</th><th>승점</th></tr>
        </thead>
        <tbody>
          {standings.map((row) => {
            const team = findTeam(teams, row.teamId)
            return (
              <tr key={row.teamId} style={teamStyle(teams, row.teamId)} className={row.streak >= 3 ? 'lg-streak' : undefined}>
                <td className="l">{started ? row.rank : '-'}</td>
                <td className="l lg-table__team">
                  <Link href={`/league/teams/${team?.slug}`} className="lg-teamcell"><TeamMark teams={teams} teamId={row.teamId} /><span>{team?.name}</span></Link>
                </td>
                <td>{row.wins}</td>
                <td>{row.losses}</td>
                <td className="lg-wide">{row.setDiff > 0 ? `+${row.setDiff}` : row.setDiff}</td>
                <td className="lg-wide">{row.winRate === null ? '-' : `${(row.winRate * 100).toFixed(1)}%`}</td>
                <td>{row.streak === 0 ? '-' : row.streak > 0 ? `${row.streak}연승` : `${-row.streak}연패`}</td>
                <td><strong>{row.points}</strong></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {breakers.length > 0 && <p className="lg-small lg-muted" style={{ padding: '0 14px 12px', margin: 0 }}>동점은 {breakers.join(', ')} 기준으로 갈랐습니다.</p>}
    </div>
  )
}

/** 이벤트 경기를 낮은 점수로 더한 종합 순위. 대진에는 영향을 주지 않는다. */
export function OverallTable({ teams, rows, pointsWin }: { teams: TeamView[]; rows: OverallRow[]; pointsWin: number }) {
  return (
    <div className="lg-panel">
      <table className="lg-table">
        <thead><tr><th className="l">순위</th><th className="l">팀</th><th>예선 승점</th><th>이벤트</th><th>종합</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.teamId}>
              <td className="l">{row.rank}</td>
              <td className="l lg-table__team"><span className="lg-teamcell"><TeamMark teams={teams} teamId={row.teamId} /><span>{findTeam(teams, row.teamId)?.name}</span></span></td>
              <td>{row.leaguePoints}</td>
              <td>+{row.eventPoints}</td>
              <td><strong>{row.total}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="lg-small lg-muted" style={{ padding: '0 14px 12px', margin: 0 }}>이벤트 경기 1승마다 {pointsWin}점을 더합니다. 플레이오프 대진은 예선 순위로만 정합니다.</p>
    </div>
  )
}

/** 플레이오프(2위 vs 3위)와 결승. 아직 정해지지 않은 자리는 조건을 적어 둔다. */
export function Bracket({ bundle, standings, linkTo }: { bundle: LeagueBundle; standings: StandingRow[]; linkTo?: (match: MatchView) => string }) {
  const { teams, matches, season } = bundle
  const plan = planBracket(standings, matches)
  const slot = (stage: 'semi' | 'final'): MatchView =>
    matches.find((match) => match.stage === stage && match.status !== 'canceled') ?? {
      id: stage, stage, round: 1, label: null, bestOf: season.rules.bestOf[stage], scheduledAt: null, status: 'scheduled', winnerTeamId: null,
      scoreBlue: 0, scoreRed: 0, streamUrl: null, discordUrl: null, finalizedAt: null, games: [], ...plan[stage],
    }
  const card = (stage: 'semi' | 'final') => {
    const match = slot(stage)
    return <div className="lg-panel"><MatchCard teams={teams} match={match} href={match.id === stage ? undefined : linkTo?.(match)} /></div>
  }
  return (
    <div className="lg-stack">
      <div className="lg-bracket">{card('semi')}{card('final')}</div>
      <p className="lg-small lg-muted" style={{ margin: 0 }}>
        예선 2위와 3위가 먼저 겨루고, 이긴 팀이 1위와 결승을 치릅니다. 예선 1위는 결승 1세트 진영을 고릅니다.
        {plan.blockedBy === 'tie_unresolved' && ' 동점이 풀리지 않아 운영진이 순위를 정한 뒤 대진이 나옵니다.'}
      </p>
    </div>
  )
}

import React from 'react'
import Link from 'next/link'
import { finalPlacing, planBracket } from '@/lib/league/bracket'
import type { OverallRow, StandingRow } from '@/lib/league/standings'
import { formatDate, formatTime } from '@/lib/league/time'
import { OUTCOME_LABEL, STATUS_LABEL, TIEBREAKER_LABEL, matchTitle, type LeagueBundle, type MatchView, type TeamView } from '@/lib/league/types'
import { TeamMark, findTeam, teamColor, teamStyle } from './team'

export { matchTitle }

function sideName(teams: TeamView[], match: MatchView, side: 'blue' | 'red') {
  const team = findTeam(teams, side === 'blue' ? match.blueTeamId : match.redTeamId)
  if (team) return team.name
  if (match.stage === 'semi' && match.round <= 2) return `정규 리그 ${match.round + (side === 'blue' ? 0 : 2)}위`
  return match.stage === 'final' ? '결승 진출팀' : '미정'
}

/** 진행 상태. 중단된 경기는 LIVE 대신 중단으로 보여준다. */
function LiveMark({ match }: { match: MatchView }) {
  return match.isPaused ? <strong>경기 중단</strong> : <span className="lg-live">LIVE</span>
}

/** 다음 경기나 진행 중 경기를 보여주는 대진판 */
export function MatchHero({ teams, match, heading, children }: { teams: TeamView[]; match: MatchView; heading?: React.ReactNode; children?: React.ReactNode }) {
  const style = { '--blue': teamColor(teams, match.blueTeamId), '--red': teamColor(teams, match.redTeamId) } as React.CSSProperties
  const scored = match.status === 'live' || match.status === 'done'
  return (
    <section className="lg-hero" style={style}>
      <div className="lg-hero__meta">
        {match.status === 'live' ? <LiveMark match={match} /> : heading}
        <span>{matchTitle(match)}</span>
        <span>Bo{match.bestOf}</span>
        {match.scheduledAt && scored && <span className="lg-num">{formatDate(match.scheduledAt)} {formatTime(match.scheduledAt)}</span>}
        {match.status === 'canceled' && <strong>취소된 경기</strong>}
        {match.outcome && <strong>{OUTCOME_LABEL[match.outcome]}{match.outcomeNote && ` (${match.outcomeNote})`}</strong>}
        {match.supervisor && <span>관전 운영위원 {match.supervisor}</span>}
      </div>
      <div className="lg-hero__versus">
        <div className="lg-hero__team">
          <TeamMark teams={teams} teamId={match.blueTeamId} large />
          <span className="lg-display lg-hero__name">{sideName(teams, match, 'blue')}</span>
        </div>
        <div className="lg-hero__center lg-num">
          {match.outcome === 'walkover'
            ? <div className="lg-hero__time">부전승</div>
            : scored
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

/** slots 는 팀이 정해지지 않은 자리에 적을 조건 [블루, 레드] */
export function MatchCard({ teams, match, href, slots }: { teams: TeamView[]; match: MatchView; href?: string; slots?: [string, string] }) {
  const scored = match.status === 'live' || match.status === 'done'
  const side = (key: 'blue' | 'red') => {
    const teamId = key === 'blue' ? match.blueTeamId : match.redTeamId
    const lost = match.status === 'done' && match.winnerTeamId !== teamId
    return (
      <div className={`lg-match__side ${lost ? 'is-loser' : ''}`}>
        <TeamMark teams={teams} teamId={teamId} />
        <span>{!teamId && slots ? slots[key === 'blue' ? 0 : 1] : sideName(teams, match, key)}</span>
        {scored && match.outcome !== 'walkover' && <b className="lg-num">{key === 'blue' ? match.scoreBlue : match.scoreRed}</b>}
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
      <div className="lg-match__status">{match.status === 'live' ? <LiveMark match={match} /> : match.outcome ? OUTCOME_LABEL[match.outcome] : STATUS_LABEL[match.status]}<br />Bo{match.bestOf}</div>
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
                  <Link href={`/league/teams/${team?.slug}`} className="lg-teamcell"><TeamMark teams={teams} teamId={row.teamId} /><span>{team?.name}{team?.disbandedAt && <span className="lg-small lg-muted"> 해체</span>}</span></Link>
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
      {breakers.length > 0 && <p className="lg-small lg-muted" style={{ padding: '0 14px 12px', margin: 0 }}>승점이 같은 팀은 {breakers.join(', ')}으로 순위를 갈랐습니다.</p>}
    </div>
  )
}

/** 이벤트 경기를 낮은 점수로 더한 종합 순위. 대진에는 영향을 주지 않는다. */
export function OverallTable({ teams, rows, pointsWin }: { teams: TeamView[]; rows: OverallRow[]; pointsWin: number }) {
  return (
    <div className="lg-panel">
      <table className="lg-table">
        <thead><tr><th className="l">순위</th><th className="l">팀</th><th>승점</th><th>이벤트</th><th>종합</th></tr></thead>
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
      <p className="lg-small lg-muted" style={{ padding: '0 14px 12px', margin: 0 }}>이벤트 경기 1승마다 {pointsWin}점을 더합니다. 파이널 라운드 진출은 정규 리그 순위로만 정합니다.</p>
    </div>
  )
}

const BLOCKED_NOTE = {
  regular_unfinished: null,
  tie_unresolved: '승점이 같은 팀이 있어 순위를 가린 뒤 대진이 나옵니다. 두 팀이면 단판 순위 결정전을 치르고, 세 팀 이상이면 운영위원회가 정합니다.',
  committee: '참가팀이 아홉 팀 이상이라 진출팀은 운영위원회가 정합니다.',
}

/** 파이널 라운드(준결승·결승). 아직 정해지지 않은 자리는 조건을 적어 둔다. */
export function Bracket({ bundle, standings, linkTo }: { bundle: LeagueBundle; standings: StandingRow[]; linkTo?: (match: MatchView) => string }) {
  const { teams, matches, season } = bundle
  const plan = planBracket(standings, matches, season.rules.finalists)
  const note = plan.blockedBy && BLOCKED_NOTE[plan.blockedBy]
  if (plan.size === null) return <p className="lg-empty">{note ?? BLOCKED_NOTE.committee}</p>
  const finalSlots: [string, string] = plan.size === 4 ? ['준결승 1경기 승자', '준결승 2경기 승자'] : ['정규 리그 1위', '정규 리그 2위']
  const card = (stage: 'semi' | 'final', round: number, pairing: { blueTeamId: string | null; redTeamId: string | null }) => {
    const match = matches.find((item) => item.stage === stage && item.round === round && item.status !== 'canceled')
    const shown: MatchView = match ?? {
      id: `${stage}-${round}`, stage, round, label: null, bestOf: season.rules.bestOf[stage], scheduledAt: null, status: 'scheduled', winnerTeamId: null,
      scoreBlue: 0, scoreRed: 0, streamUrl: null, discordUrl: null, finalizedAt: null, isPaused: false, supervisor: null, outcome: null, outcomeNote: null, games: [], ...pairing,
    }
    return <div key={shown.id} className="lg-panel"><MatchCard teams={teams} match={shown} href={match && linkTo?.(match)} slots={stage === 'final' ? finalSlots : undefined} /></div>
  }
  return (
    <div className="lg-stack">
      {plan.size === 4
        ? <div className="lg-bracket"><div className="lg-stack">{plan.semis.map((pairing, index) => card('semi', index + 1, pairing))}</div>{card('final', 1, plan.final)}</div>
        : card('final', 1, plan.final)}
      <p className="lg-small lg-muted" style={{ margin: 0 }}>
        {plan.size === 4 ? '정규 리그 상위 네 팀이 1위 대 3위, 2위 대 4위로 준결승을 치르고, 이긴 두 팀이 결승에서 만납니다.' : '정규 리그 상위 두 팀이 바로 결승을 치릅니다.'}
        {note && ` ${note}`}
      </p>
    </div>
  )
}

/** 결승이 끝난 뒤의 최종 순위 */
export function FinalResult({ bundle }: { bundle: LeagueBundle }) {
  const { teams, matches } = bundle
  const placing = finalPlacing(matches)
  if (!placing) return null
  const name = (id: string) => findTeam(teams, id)?.name
  return (
    <section className="lg-panel lg-champion" style={teamStyle(teams, placing.champion)}>
      <TeamMark teams={teams} teamId={placing.champion} large />
      <div>
        <h2 className="lg-small" style={{ margin: 0 }}>우승</h2>
        <div className="lg-display lg-champion__name">{name(placing.champion)}</div>
      </div>
      <dl className="lg-facts">
        {placing.runnerUp && <div><dt>준우승</dt><dd>{name(placing.runnerUp)}</dd></div>}
        {placing.third.length > 0 && <div><dt>{placing.third.length > 1 ? '공동 3위' : '3위'}</dt><dd>{placing.third.map(name).join(', ')}</dd></div>}
      </dl>
    </section>
  )
}

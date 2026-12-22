'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { callLeague } from '@/components/league/client'
import { matchTitle } from '@/components/league/matches'
import { TeamMark, findTeam, teamTokensCss } from '@/components/league/team'
import { finalistCount } from '@/lib/league/bracket'
import { rosterGaps } from '@/lib/league/roster'
import { cupDates, firstMatchAt, isRosterLocked } from '@/lib/league/schedule'
import { computeStandings } from '@/lib/league/standings'
import { formatDate, formatDateTime, toKstInput } from '@/lib/league/time'
import {
  PLAYER_ROLES, ROLE_LABEL, STAGE_LABEL, STATUS_LABEL, MATCH_STAGES, isStaff,
  type LeagueBundle, type MatchView, type PlayerView, type SeasonView, type TeamView,
} from '@/lib/league/types'
import type { ClipView, MarketView } from '@/lib/league/details'
import { MarketControls, MatchControls } from './MatchControls'
import { FieldForm, type Field, type FormValues } from './FieldForm'

interface Overview {
  bundle: LeagueBundle
  cheers: Array<{ id: string; teamId: string; body: string; isHidden: boolean; createdAt: string; username: string | null }>
  admins: Array<{ id: string; username: string | null; displayName: string | null }>
  playerLinks: Array<{ id: string; riotGameName: string | null; riotTagLine: string | null; approvalNote: string | null }>
  clips: ClipView[]
  markets: MarketView[]
  riotEnabled: boolean
}

const SEASON_STATUS_OPTIONS = [
  { value: 'draft', label: '준비 중 (비공개)' }, { value: 'regular', label: '정규 리그' }, { value: 'playoffs', label: '파이널 라운드' }, { value: 'done', label: '종료' },
]
const BEST_OF_OPTIONS = [1, 3, 5].map((value) => ({ value: String(value), label: `Bo${value}` }))
const TEAM_FIELDS: Field[] = [
  { name: 'name', label: '팀 이름', required: true },
  { name: 'shortName', label: '약칭 (4자 이하)', required: true },
  { name: 'slug', label: '주소 (영문)', required: true, placeholder: 'team-a' },
  { name: 'sortOrder', label: '표시 순서', type: 'number' },
  { name: 'color', label: '팀 컬러 (라이트)', type: 'color' },
  { name: 'colorDark', label: '팀 컬러 (다크)', type: 'color' },
  { name: 'emblemUrl', label: '엠블럼 이미지 주소', wide: true },
  { name: 'motto', label: '출사표', wide: true },
  { name: 'intro', label: '팀 소개', type: 'textarea' },
]
const APPROVAL_FIELD: Field = { name: 'approvalNote', label: '운영위원회 승인 사유 (공개하지 않음)', wide: true }
const TABS = [['matches', '경기'], ['teams', '팀·선수'], ['clips', '클립'], ['season', '시즌'], ['cheers', '응원']] as const
type Tab = (typeof TABS)[number][0]

const teamOptions = (teams: TeamView[], empty: string) => [{ value: '', label: empty }, ...teams.map((team) => ({ value: team.id, label: team.name }))]

export function AdminConsole({ seasons, initialSeasonId, isSiteAdmin }: { seasons: SeasonView[]; initialSeasonId: string | null; isSiteAdmin: boolean }) {
  const router = useRouter()
  const [seasonId, setSeasonId] = useState(initialSeasonId)
  const [tab, setTab] = useState<Tab>('matches')
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!seasonId) return
    const result = await callLeague<Overview>(`admin/overview?seasonId=${seasonId}`)
    setError(result.error ?? '')
    if (!result.error) setData(result as Overview)
  }, [seasonId])
  useEffect(() => { void load() }, [load])

  /** 저장한 뒤 이 화면과 공개 화면을 함께 새로 읽는다. */
  const save = useCallback(async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) => {
    const result = await callLeague(path, method, body)
    if (result.error) return result.error
    await load()
    router.refresh()
    return undefined
  }, [load, router])

  const createSeason = async (values: Record<string, unknown>) => {
    const result = await callLeague<{ item: { id: string } }>('admin/seasons', 'POST', values)
    if (result.error) return result.error
    setSeasonId(result.item!.id)
    router.refresh()
    return undefined
  }

  return (
    <>
      <div className="lg-actions">
        <h1 className="lg-display lg-h1" style={{ marginRight: 'auto' }}>대회 관리</h1>
        {seasons.length > 0 && (
          <select className="lg-input" style={{ width: 'auto' }} value={seasonId ?? ''} onChange={(event) => { setData(null); setSeasonId(event.target.value) }} aria-label="시즌">
            {seasons.map((season) => <option key={season.id} value={season.id}>{season.name} ({season.slug})</option>)}
          </select>
        )}
      </div>
      {isSiteAdmin && (
        <details className="lg-panel" open={seasons.length === 0}>
          <summary>새 시즌 만들기</summary>
          <div className="lg-pad">
            <FieldForm submitLabel="시즌 만들기" initial={{ name: '작업공작소 리그컵', slug: '' }} onSubmit={createSeason}
              fields={[{ name: 'name', label: '시즌 이름', required: true }, { name: 'slug', label: '주소 (영문)', required: true, placeholder: '2027-cup' }]} />
          </div>
        </details>
      )}
      {error && <p role="alert" className="lg-error">{error}</p>}
      {data && (
        <React.Fragment key={data.bundle.season.id}>
          <style dangerouslySetInnerHTML={{ __html: teamTokensCss(data.bundle.teams) }} />
          <div className="lg-tabs" role="tablist">
            {TABS.map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} className={`lg-btn lg-btn--sm ${tab === key ? 'lg-btn--main' : ''}`} style={{ marginLeft: 12 }} onClick={() => setTab(key)}>{label}</button>)}
          </div>
          {tab === 'matches' && <MatchesTab data={data} save={save} />}
          {tab === 'teams' && <TeamsTab data={data} save={save} />}
          {tab === 'clips' && <ClipsTab data={data} save={save} />}
          {tab === 'season' && <SeasonTab data={data} save={save} isSiteAdmin={isSiteAdmin} />}
          {tab === 'cheers' && <CheersTab data={data} save={save} />}
        </React.Fragment>
      )}
    </>
  )
}

export type Save = (path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) => Promise<string | undefined>
interface TabProps { data: Overview; save: Save }

/** 실패하면 단추 옆에 이유를 보여준다. confirm 이 있으면 먼저 묻는다. */
export function ActionButton({ label, onAction, confirm, danger, main }: { label: string; onAction: () => Promise<string | undefined>; confirm?: string; danger?: boolean; main?: boolean }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (confirm && !window.confirm(confirm)) return
    setBusy(true)
    setError((await onAction()) ?? '')
    setBusy(false)
  }
  return (
    <>
      <button type="button" className={`lg-btn lg-btn--sm ${danger ? 'lg-btn--danger' : ''} ${main ? 'lg-btn--main' : ''}`} disabled={busy} onClick={run}>{label}</button>
      {error && <span role="alert" className="lg-error">{error}</span>}
    </>
  )
}

function MatchesTab({ data, save }: TabProps) {
  const { teams, matches, season } = data.bundle
  const fields: Field[] = [
    { name: 'stage', label: '단계', type: 'select', options: MATCH_STAGES.map((stage) => ({ value: stage, label: STAGE_LABEL[stage] })) },
    { name: 'round', label: '순번', type: 'number' },
    { name: 'blueTeamId', label: '블루 팀', type: 'select', options: teamOptions(teams, '미정') },
    { name: 'redTeamId', label: '레드 팀', type: 'select', options: teamOptions(teams, '미정') },
    { name: 'bestOf', label: '경기 방식', type: 'select', options: BEST_OF_OPTIONS },
    { name: 'scheduledAt', label: '일시 (한국 시간)', type: 'datetime-local' },
    { name: 'label', label: '경기 이름 (선택)' },
    { name: 'supervisor', label: '관전 운영위원' },
    { name: 'streamUrl', label: '중계 주소', type: 'url' },
    { name: 'discordUrl', label: '디스코드 주소', type: 'url' },
  ]
  const toValues = (match: MatchView): FormValues => ({
    stage: match.stage, round: String(match.round), blueTeamId: match.blueTeamId ?? '', redTeamId: match.redTeamId ?? '', bestOf: String(match.bestOf),
    scheduledAt: toKstInput(match.scheduledAt), label: match.label ?? '', supervisor: match.supervisor ?? '', streamUrl: match.streamUrl ?? '', discordUrl: match.discordUrl ?? '',
  })
  const payload = (values: Record<string, unknown>) => ({ ...values, bestOf: Number(values.bestOf) })
  const drawable = !matches.some((match) => match.stage === 'regular' && match.status !== 'canceled')
  const entrants = teams.filter((team) => !team.disbandedAt).length
  return (
    <div className="lg-stack">
      {drawable && (
        <section className="lg-panel lg-pad lg-stack">
          <h2 className="lg-h2">정규 리그 대진 추첨</h2>
          <p className="lg-small lg-muted" style={{ margin: 0 }}>등록한 팀을 무작위로 섞어 서로 두 번씩 붙는 경기를 만듭니다. 일정은 추첨 뒤에 경기마다 넣습니다.</p>
          {entrants < 2
            ? <p className="lg-small" style={{ margin: 0 }}>팀을 두 팀 이상 등록하면 추첨할 수 있습니다.</p>
            : <div className="lg-actions"><ActionButton label={`${entrants}팀 추첨하기`} main confirm={`${entrants}팀으로 정규 리그 ${entrants * (entrants - 1)}경기를 만들까요?`} onAction={() => save('admin/draw', 'POST', { seasonId: season.id })} /></div>}
        </section>
      )}
      <p className="lg-small lg-muted" style={{ margin: 0 }}>일정을 바꾸면 경기 2일 전까지 두 팀에 알려야 합니다.</p>
      <details className="lg-panel">
        <summary>경기 추가</summary>
        <div className="lg-pad">
          <FieldForm fields={fields} submitLabel="경기 추가" resetOnSuccess
            initial={{ stage: 'regular', round: String(matches.filter((match) => match.stage === 'regular').length + 1), bestOf: String(season.rules.bestOf.regular) }}
            onSubmit={(values) => save('admin/matches', 'POST', { ...payload(values), seasonId: season.id })} />
        </div>
      </details>
      {matches.map((match) => (
        <details key={match.id} className="lg-panel">
          <summary>
            {matchTitle(match)} · {findTeam(teams, match.blueTeamId)?.name ?? '미정'} vs {findTeam(teams, match.redTeamId)?.name ?? '미정'}
            <span className="lg-muted lg-small lg-num"> {match.scheduledAt ? formatDateTime(match.scheduledAt) : '일정 미정'} · {STATUS_LABEL[match.status]}</span>
          </summary>
          <div className="lg-pad lg-stack">
            <MatchControls match={match} teams={teams} save={save} />
            <MarketControls match={match} markets={data.markets.filter((market) => market.matchId === match.id)} save={save} />
            <FieldForm key={JSON.stringify(match)} fields={fields} initial={toValues(match)} submitLabel="일정 저장" onSubmit={(values) => save(`admin/matches/${match.id}`, 'PATCH', payload(values))} />
          </div>
        </details>
      ))}
    </div>
  )
}

function TeamsTab({ data, save }: TabProps) {
  const { teams, players, season, matches } = data.bundle
  const first = firstMatchAt(season, matches)
  const locked = isRosterLocked(first)
  const approval = locked ? [APPROVAL_FIELD] : []
  const toValues = (team: TeamView): FormValues => ({
    name: team.name, shortName: team.shortName, slug: team.slug, sortOrder: String(team.sortOrder), color: team.color, colorDark: team.colorDark,
    emblemUrl: team.emblemUrl ?? '', motto: team.motto ?? '', intro: team.intro ?? '',
  })
  const playerFields: Field[] = [
    { name: 'nickname', label: '닉네임', required: true },
    { name: 'role', label: '포지션', type: 'select', options: PLAYER_ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role] })) },
    { name: 'teamId', label: '팀', type: 'select', options: teams.map((team) => ({ value: team.id, label: team.name })) },
    { name: 'riotGameName', label: 'Riot ID' },
    { name: 'riotTagLine', label: '태그 (# 뒤)' },
    { name: 'isCaptain', label: '주장', type: 'checkbox' },
    { name: 'isMember', label: '작업공작소 소속', type: 'checkbox' },
    ...approval,
  ]
  const playerValues = (player: PlayerView): FormValues => {
    const link = data.playerLinks.find((item) => item.id === player.id)
    return { nickname: player.nickname, role: player.role, teamId: player.teamId, riotGameName: link?.riotGameName ?? '', riotTagLine: link?.riotTagLine ?? '', isCaptain: player.isCaptain, isMember: player.isMember }
  }
  const [tierResult, setTierResult] = useState('')
  const readTiers = async () => {
    const result = await callLeague<{ updated: number; missing: string[] }>('admin/tiers', 'POST', { seasonId: season.id })
    if (result.error) return result.error
    setTierResult(`${result.updated}명을 새로 읽었습니다.${result.missing?.length ? ` 찾지 못한 Riot ID: ${result.missing.join(', ')}` : ''}`)
    return undefined
  }
  return (
    <div className="lg-stack">
      {data.riotEnabled && <div className="lg-actions"><ActionButton label="Riot 티어 읽기" onAction={readTiers} /><span className="lg-small lg-muted">{tierResult || '하루에 한 번만 새로 읽습니다.'}</span></div>}
      <p className="lg-small" style={{ margin: 0 }}>
        {first ? `명단 확정일은 ${formatDate(`${cupDates(first).roster}T00:00:00+09:00`)}입니다. ` : '첫 경기 날짜나 시즌 시작일을 정하면 명단 확정일이 정해집니다. '}
        {locked && '확정일이 지나 명단, 팀명, 팀 컬러를 바꾸려면 운영위원회 승인 사유를 적어야 합니다.'}
      </p>
      <details className="lg-panel" open={teams.length === 0}>
        <summary>팀 추가</summary>
        <div className="lg-pad">
            <FieldForm fields={TEAM_FIELDS} submitLabel="팀 추가" resetOnSuccess initial={{ color: '#3B82F6', colorDark: '#60A5FA', sortOrder: String(teams.length) }}
              onSubmit={(values) => save('admin/teams', 'POST', { ...values, sortOrder: values.sortOrder ?? teams.length, seasonId: season.id })} />
        </div>
      </details>
      {teams.map((team) => {
        const everyone = players.filter((player) => player.teamId === team.id)
        const roster = everyone.filter((player) => player.isActive)
        const former = everyone.filter((player) => !player.isActive)
        const gaps = team.disbandedAt ? [] : rosterGaps(roster)
        return (
          <details key={team.id} className="lg-panel">
            <summary>{team.name} <span className="lg-small lg-muted">{team.disbandedAt ? '해체' : `선수 ${roster.filter((player) => !isStaff(player.role)).length}명${gaps.length ? ' · 확인 필요' : ''}`}</span></summary>
            <div className="lg-pad lg-stack">
              {gaps.length > 0 && <p className="lg-error">{gaps.join(' ')}</p>}
              <FieldForm key={JSON.stringify(team)} fields={[...TEAM_FIELDS, ...approval]} initial={toValues(team)} submitLabel="팀 저장" onSubmit={(values) => save(`admin/teams/${team.id}`, 'PATCH', { ...values, sortOrder: values.sortOrder ?? 0 })}>
                {team.disbandedAt
                  ? <ActionButton label="해체 취소" confirm="해체를 취소할까요? 이미 부전승으로 끝난 경기는 경기 탭에서 결과 정정을 눌러야 되돌아갑니다." onAction={() => save(`admin/teams/${team.id}`, 'PATCH', { disbanded: false })} />
                  : <ActionButton label="해체 처리" danger confirm={`${team.name}을(를) 해체로 처리할까요? 치른 경기 기록은 남습니다. 아직 시작하지 않은 파이널 라운드 경기는 상대 팀이 부전승으로 이깁니다.`} onAction={() => save(`admin/teams/${team.id}`, 'PATCH', { disbanded: true })} />}
                <ActionButton label="팀 삭제" danger confirm={`${team.name}과 소속 선수를 지울까요? 되돌릴 수 없습니다.`} onAction={() => save(`admin/teams/${team.id}`, 'DELETE')} />
              </FieldForm>
              <h3 className="lg-h2">명단</h3>
              {roster.map((player) => (
                <details key={player.id} className="lg-panel">
                  <summary>{ROLE_LABEL[player.role]} · {player.nickname}{player.isCaptain ? ' (주장)' : ''}</summary>
                  <div className="lg-pad">
                    <FieldForm key={JSON.stringify(player)} fields={playerFields} initial={playerValues(player)} submitLabel="저장" onSubmit={(values) => save(`admin/players/${player.id}`, 'PATCH', values)}>
                      <RemovePlayer player={player} locked={locked} save={save} />
                      {!locked && <ActionButton label="삭제" danger confirm={`${player.nickname} 선수를 지울까요?`} onAction={() => save(`admin/players/${player.id}`, 'DELETE')} />}
                    </FieldForm>
                  </div>
                </details>
              ))}
              {former.map((player) => (
                <div key={player.id} className="lg-panel lg-row">
                  <span className="grow lg-muted">{player.nickname}<br /><span className="lg-small">명단에서 뺀 사람{data.playerLinks.find((item) => item.id === player.id)?.approvalNote && ` · ${data.playerLinks.find((item) => item.id === player.id)?.approvalNote}`}</span></span>
                  {!locked && <ActionButton label="다시 등록" onAction={() => save(`admin/players/${player.id}`, 'PATCH', { isActive: true })} />}
                </div>
              ))}
              <details className="lg-panel">
                <summary>선수·감독·코치 추가</summary>
                <div className="lg-pad">
                  <FieldForm fields={playerFields} submitLabel="추가" resetOnSuccess initial={{ role: 'TOP', teamId: team.id, isCaptain: false, isMember: false }} onSubmit={(values) => save('admin/players', 'POST', { ...values, seasonId: season.id })} />
                </div>
              </details>
            </div>
          </details>
        )
      })}
    </div>
  )
}

/** 이미 뛴 기록을 지우지 않고 명단에서만 뺀다. 명단 확정 뒤에는 승인 사유를 함께 받는다. */
function RemovePlayer({ player, locked, save }: { player: PlayerView; locked: boolean; save: Save }) {
  const [reason, setReason] = useState('')
  return (
    <>
      {locked && <input className="lg-input" style={{ width: 220 }} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="명단에서 빼는 승인 사유" aria-label="명단에서 빼는 승인 사유" maxLength={200} />}
      <ActionButton label="명단에서 빼기" danger confirm={`${player.nickname}을(를) 명단에서 뺄까요? 경기 기록은 남습니다.`}
        onAction={() => save(`admin/players/${player.id}`, 'PATCH', { isActive: false, ...(reason.trim() ? { approvalNote: reason } : {}) })} />
    </>
  )
}

function SeasonTab({ data, save, isSiteAdmin }: TabProps & { isSiteAdmin: boolean }) {
  const { season, teams, matches } = data.bundle
  const { rules } = season
  const saveRules = (values: Record<string, unknown>) => save(`admin/seasons/${season.id}`, 'PATCH', {
    rules: {
      ...rules, pointsWin: values.pointsWin, pointsLoss: values.pointsLoss, eventPointsWin: values.eventPointsWin,
      bestOf: { regular: Number(values.regular), semi: Number(values.semi), final: Number(values.final) },
      points: { signup: values.signup, daily: values.daily, minStake: values.minStake },
    },
  })
  const standings = computeStandings(teams.map((team) => team.id), matches, rules)
  // 두 팀 동률은 순위 결정전으로 가르므로 세 팀 이상만 여기서 정한다
  const ties = Array.from(new Set(standings.filter((row) => row.played > 0).map((row) => row.points)))
    .map((points) => standings.filter((row) => row.points === points).map((row) => row.teamId)).filter((group) => group.length > 2)
  const picked = (values: Record<string, unknown>, count: number) => Array.from({ length: count }, (_, index) => values[`rank${index}`]).filter(Boolean) as string[]
  const rankFields = (count: number, options: TeamView[]): Field[] => Array.from({ length: count }, (_, index) => ({ name: `rank${index}`, label: `${index + 1}번째`, type: 'select' as const, options: teamOptions(options, '정하지 않음') }))
  const rankValues = (ids: string[]): FormValues => Object.fromEntries(ids.map((id, index) => [`rank${index}`, id]))
  const patchRules = (patch: Partial<typeof rules>) => save(`admin/seasons/${season.id}`, 'PATCH', { rules: { ...rules, ...patch } })
  return (
    <div className="lg-stack">
      <section className="lg-panel lg-pad">
        <h2 className="lg-h2" style={{ marginBottom: 12 }}>시즌 정보</h2>
        <FieldForm submitLabel="시즌 저장" onSubmit={(values) => save(`admin/seasons/${season.id}`, 'PATCH', values)}
          initial={{ name: season.name, slug: season.slug, status: season.status, startsAt: toKstInput(season.startsAt), endsAt: toKstInput(season.endsAt) }}
          fields={[
            { name: 'name', label: '시즌 이름', required: true }, { name: 'slug', label: '주소 (영문)', required: true },
            { name: 'status', label: '상태', type: 'select', options: SEASON_STATUS_OPTIONS },
            { name: 'startsAt', label: '시작 (첫 경기 예정일)', type: 'datetime-local' }, { name: 'endsAt', label: '종료', type: 'datetime-local' },
          ]} />
      </section>
      <section className="lg-panel lg-pad">
        <h2 className="lg-h2" style={{ marginBottom: 12 }}>점수와 경기 방식</h2>
        <FieldForm submitLabel="규칙 저장" onSubmit={saveRules}
          initial={{
            pointsWin: String(rules.pointsWin), pointsLoss: String(rules.pointsLoss), eventPointsWin: String(rules.eventPointsWin),
            regular: String(rules.bestOf.regular), semi: String(rules.bestOf.semi), final: String(rules.bestOf.final),
            signup: String(rules.points.signup), daily: String(rules.points.daily), minStake: String(rules.points.minStake),
          }}
          fields={[
            { name: 'pointsWin', label: '승리 승점', type: 'number', required: true }, { name: 'pointsLoss', label: '패배 승점', type: 'number', required: true },
            { name: 'eventPointsWin', label: '이벤트 승리 점수', type: 'number', required: true },
            { name: 'regular', label: '정규 리그 방식', type: 'select', options: BEST_OF_OPTIONS }, { name: 'semi', label: '준결승 방식', type: 'select', options: BEST_OF_OPTIONS }, { name: 'final', label: '결승 방식', type: 'select', options: BEST_OF_OPTIONS },
            { name: 'signup', label: '예측 첫 참여 포인트', type: 'number', required: true }, { name: 'daily', label: '출석 포인트', type: 'number', required: true }, { name: 'minStake', label: '최소 베팅', type: 'number', required: true },
          ]} />
      </section>
      {ties.map((group) => (
        <section key={group.join()} className="lg-panel lg-pad">
          <h2 className="lg-h2">동률 순위 정하기</h2>
          <p className="lg-small lg-muted" style={{ margin: '4px 0 12px' }}>{group.map((id) => findTeam(teams, id)?.name).join(', ')}의 승점이 같습니다. 세 팀 이상이 같으면 운영위원회가 정한 순서로 순위를 매깁니다.</p>
          <FieldForm submitLabel="순서 저장" fields={rankFields(group.length, teams.filter((team) => group.includes(team.id)))} initial={rankValues(rules.manualOrder.filter((id) => group.includes(id)))}
            onSubmit={(values) => patchRules({ manualOrder: [...rules.manualOrder.filter((id) => !group.includes(id)), ...picked(values, group.length)] })} />
        </section>
      ))}
      <section className="lg-panel lg-pad">
        <h2 className="lg-h2">파이널 라운드 진출팀</h2>
        <p className="lg-small lg-muted" style={{ margin: '4px 0 12px' }}>
          {finalistCount(teams.length) === null ? '아홉 팀 이상이라 운영위원회가 진출팀을 정해야 합니다.' : `지금 ${teams.length}팀이라 상위 ${finalistCount(teams.length)}팀이 자동으로 올라갑니다. 팀 해체처럼 운영위원회가 따로 정할 때만 고르세요.`} 순위 순서로 2팀 또는 4팀을 고르면 정규 리그 결과 대신 이 순서로 대진을 만듭니다. 모두 비우면 순위로 돌아갑니다.
        </p>
        <FieldForm submitLabel="진출팀 저장" fields={rankFields(4, teams)} initial={rankValues(rules.finalists)} onSubmit={(values) => patchRules({ finalists: picked(values, 4) })} />
      </section>
      <section className="lg-panel">
        <h2 className="lg-h2 lg-pad">대회 운영진</h2>
        <p className="lg-row lg-small lg-muted" style={{ margin: 0 }}>위키 관리자는 항상 운영할 수 있습니다.</p>
        {data.admins.map((admin) => (
          <div key={admin.id} className="lg-row">
            <span className="grow">{admin.displayName || admin.username || admin.id}</span>
            {isSiteAdmin && <ActionButton label="빼기" danger confirm="운영진에서 뺄까요?" onAction={() => save(`admin/admins/${admin.id}?seasonId=${season.id}`, 'DELETE')} />}
          </div>
        ))}
        {isSiteAdmin && <div className="lg-pad"><FieldForm fields={[{ name: 'username', label: '위키 사용자 이름', required: true }]} initial={{}} submitLabel="운영진 추가" resetOnSuccess onSubmit={(values) => save('admin/admins', 'POST', { ...values, seasonId: season.id })} /></div>}
      </section>
    </div>
  )
}

function ClipsTab({ data, save }: TabProps) {
  const { matches, players, season } = data.bundle
  return (
    <div className="lg-stack">
      <section className="lg-panel lg-pad">
        <FieldForm submitLabel="클립 등록" resetOnSuccess initial={{}} onSubmit={(values) => save('admin/clips', 'POST', { ...values, seasonId: season.id })}
          fields={[
            { name: 'title', label: '제목', required: true }, { name: 'url', label: '주소 (유튜브·치지직·SOOP)', type: 'url', required: true },
            { name: 'matchId', label: '경기', type: 'select', options: [{ value: '', label: '정하지 않음' }, ...matches.map((match) => ({ value: match.id, label: matchTitle(match) }))] },
            { name: 'playerId', label: '선수', type: 'select', options: [{ value: '', label: '정하지 않음' }, ...players.map((player) => ({ value: player.id, label: player.nickname }))] },
          ]} />
      </section>
      {data.clips.length > 0 && (
        <div className="lg-panel">
          {data.clips.map((clip) => (
            <div key={clip.id} className="lg-row">
              <a className="grow" href={clip.url} target="_blank" rel="noopener noreferrer">{clip.title}<br /><span className="lg-small lg-muted">{matches.filter((match) => match.id === clip.matchId).map(matchTitle)} {players.find((player) => player.id === clip.playerId)?.nickname}</span></a>
              <ActionButton label="삭제" danger confirm="이 클립을 지울까요?" onAction={() => save(`admin/clips/${clip.id}`, 'DELETE')} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function CheersTab({ data, save }: TabProps) {
  if (!data.cheers.length) return <p className="lg-empty">아직 응원이 없습니다.</p>
  return (
    <div className="lg-panel">
      {data.cheers.map((cheer) => (
        <div key={cheer.id} className="lg-row">
          <TeamMark teams={data.bundle.teams} teamId={cheer.teamId} />
          <span className={`grow ${cheer.isHidden ? 'lg-muted' : ''}`}>{cheer.body}<br /><span className="lg-small lg-muted">{cheer.username ?? '탈퇴한 사용자'} · {formatDateTime(cheer.createdAt)}{cheer.isHidden && ' · 숨김'}</span></span>
          <ActionButton label={cheer.isHidden ? '다시 보이기' : '숨기기'} onAction={() => save(`admin/cheers/${cheer.id}`, 'PATCH', { isHidden: !cheer.isHidden })} />
        </div>
      ))}
    </div>
  )
}

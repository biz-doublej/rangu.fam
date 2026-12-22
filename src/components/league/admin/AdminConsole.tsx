'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { callLeague } from '@/components/league/client'
import { matchTitle } from '@/components/league/matches'
import { TeamMark, findTeam, teamTokensCss } from '@/components/league/team'
import { formatDateTime, toKstInput } from '@/lib/league/time'
import {
  PLAYER_ROLES, ROLE_LABEL, STAGE_LABEL, STATUS_LABEL, TIEBREAKER_LABEL, MATCH_STAGES,
  type LeagueBundle, type MatchView, type PlayerView, type SeasonView, type TeamView,
} from '@/lib/league/types'
import type { ClipView, MarketView } from '@/lib/league/details'
import { MarketControls, MatchControls } from './MatchControls'
import { FieldForm, type Field, type FormValues } from './FieldForm'

interface Overview {
  bundle: LeagueBundle
  cheers: Array<{ id: string; teamId: string; body: string; isHidden: boolean; createdAt: string; username: string | null }>
  admins: Array<{ id: string; username: string | null; displayName: string | null }>
  playerLinks: Array<{ id: string; riotGameName: string | null; riotTagLine: string | null }>
  clips: ClipView[]
  markets: MarketView[]
  riotEnabled: boolean
}

const SEASON_STATUS_OPTIONS = [
  { value: 'draft', label: '준비 중 (비공개)' }, { value: 'regular', label: '예선' }, { value: 'playoffs', label: '플레이오프' }, { value: 'done', label: '종료' },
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
            <FieldForm submitLabel="시즌 만들기" initial={{ name: '이랑 LoL 3파전', slug: '' }} onSubmit={createSeason}
              fields={[{ name: 'name', label: '시즌 이름', required: true }, { name: 'slug', label: '주소 (영문)', required: true, placeholder: '2027-winter' }]} />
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
    { name: 'streamUrl', label: '중계 주소', type: 'url' },
    { name: 'discordUrl', label: '디스코드 주소', type: 'url' },
  ]
  const toValues = (match: MatchView): FormValues => ({
    stage: match.stage, round: String(match.round), blueTeamId: match.blueTeamId ?? '', redTeamId: match.redTeamId ?? '', bestOf: String(match.bestOf),
    scheduledAt: toKstInput(match.scheduledAt), label: match.label ?? '', streamUrl: match.streamUrl ?? '', discordUrl: match.discordUrl ?? '',
  })
  const payload = (values: Record<string, unknown>) => ({ ...values, bestOf: Number(values.bestOf) })
  return (
    <div className="lg-stack">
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
  const { teams, players, season } = data.bundle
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
  ]
  const playerValues = (player: PlayerView): FormValues => {
    const link = data.playerLinks.find((item) => item.id === player.id)
    return { nickname: player.nickname, role: player.role, teamId: player.teamId, riotGameName: link?.riotGameName ?? '', riotTagLine: link?.riotTagLine ?? '', isCaptain: player.isCaptain }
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
      {teams.length < 3 && (
        <details className="lg-panel" open={teams.length === 0}>
          <summary>팀 추가</summary>
          <div className="lg-pad">
            <FieldForm fields={TEAM_FIELDS} submitLabel="팀 추가" resetOnSuccess initial={{ color: '#3B82F6', colorDark: '#60A5FA', sortOrder: String(teams.length) }}
              onSubmit={(values) => save('admin/teams', 'POST', { ...values, sortOrder: values.sortOrder ?? teams.length, seasonId: season.id })} />
          </div>
        </details>
      )}
      {teams.map((team) => {
        const roster = players.filter((player) => player.teamId === team.id)
        return (
          <details key={team.id} className="lg-panel">
            <summary>{team.name} <span className="lg-small lg-muted">선수 {roster.length}명</span></summary>
            <div className="lg-pad lg-stack">
              <FieldForm key={JSON.stringify(team)} fields={TEAM_FIELDS} initial={toValues(team)} submitLabel="팀 저장" onSubmit={(values) => save(`admin/teams/${team.id}`, 'PATCH', { ...values, sortOrder: values.sortOrder ?? 0 })}>
                <ActionButton label="팀 삭제" danger confirm={`${team.name}과 소속 선수를 지울까요? 되돌릴 수 없습니다.`} onAction={() => save(`admin/teams/${team.id}`, 'DELETE')} />
              </FieldForm>
              <h3 className="lg-h2">선수</h3>
              {roster.map((player) => (
                <details key={player.id} className="lg-panel">
                  <summary>{ROLE_LABEL[player.role]} · {player.nickname}{player.isCaptain ? ' (주장)' : ''}</summary>
                  <div className="lg-pad">
                    <FieldForm key={JSON.stringify(player)} fields={playerFields} initial={playerValues(player)} submitLabel="선수 저장" onSubmit={(values) => save(`admin/players/${player.id}`, 'PATCH', values)}>
                      <ActionButton label="선수 삭제" danger confirm={`${player.nickname} 선수를 지울까요?`} onAction={() => save(`admin/players/${player.id}`, 'DELETE')} />
                    </FieldForm>
                  </div>
                </details>
              ))}
              <details className="lg-panel">
                <summary>선수 추가</summary>
                <div className="lg-pad">
                  <FieldForm fields={playerFields} submitLabel="선수 추가" resetOnSuccess initial={{ role: 'TOP', teamId: team.id, isCaptain: false }} onSubmit={(values) => save('admin/players', 'POST', { ...values, seasonId: season.id })} />
                </div>
              </details>
            </div>
          </details>
        )
      })}
    </div>
  )
}

function SeasonTab({ data, save, isSiteAdmin }: TabProps & { isSiteAdmin: boolean }) {
  const { season, teams } = data.bundle
  const { rules } = season
  const saveRules = (values: Record<string, unknown>) => save(`admin/seasons/${season.id}`, 'PATCH', {
    rules: {
      ...rules, pointsWin: values.pointsWin, pointsLoss: values.pointsLoss, eventPointsWin: values.eventPointsWin,
      bestOf: { regular: Number(values.regular), semi: Number(values.semi), final: Number(values.final) },
      points: { signup: values.signup, daily: values.daily, minStake: values.minStake },
    },
  })
  const saveOrder = (values: Record<string, unknown>) => {
    const manualOrder = [values.first, values.second, values.third].filter(Boolean)
    return save(`admin/seasons/${season.id}`, 'PATCH', { rules: { ...rules, manualOrder } })
  }
  return (
    <div className="lg-stack">
      <section className="lg-panel lg-pad">
        <h2 className="lg-h2" style={{ marginBottom: 12 }}>시즌 정보</h2>
        <FieldForm submitLabel="시즌 저장" onSubmit={(values) => save(`admin/seasons/${season.id}`, 'PATCH', values)}
          initial={{ name: season.name, slug: season.slug, status: season.status, startsAt: toKstInput(season.startsAt), endsAt: toKstInput(season.endsAt) }}
          fields={[
            { name: 'name', label: '시즌 이름', required: true }, { name: 'slug', label: '주소 (영문)', required: true },
            { name: 'status', label: '상태', type: 'select', options: SEASON_STATUS_OPTIONS },
            { name: 'startsAt', label: '시작', type: 'datetime-local' }, { name: 'endsAt', label: '종료', type: 'datetime-local' },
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
            { name: 'regular', label: '예선 방식', type: 'select', options: BEST_OF_OPTIONS }, { name: 'semi', label: '플레이오프 방식', type: 'select', options: BEST_OF_OPTIONS }, { name: 'final', label: '결승 방식', type: 'select', options: BEST_OF_OPTIONS },
            { name: 'signup', label: '예측 첫 참여 포인트', type: 'number', required: true }, { name: 'daily', label: '출석 포인트', type: 'number', required: true }, { name: 'minStake', label: '최소 베팅', type: 'number', required: true },
          ]} />
      </section>
      <section className="lg-panel lg-pad">
        <h2 className="lg-h2">동점 순위 정하기</h2>
        <p className="lg-small lg-muted" style={{ margin: '4px 0 12px' }}>승점이 같으면 {rules.tiebreakers.map((item) => TIEBREAKER_LABEL[item]).join(' → ')} 순서로 봅니다. 앞의 기준으로 못 가린 팀에만 아래 순서를 씁니다.</p>
        <FieldForm submitLabel="순서 저장" onSubmit={saveOrder}
          initial={{ first: rules.manualOrder[0] ?? '', second: rules.manualOrder[1] ?? '', third: rules.manualOrder[2] ?? '' }}
          fields={[['first', '먼저'], ['second', '그다음'], ['third', '마지막']].map(([name, label]) => ({ name, label, type: 'select' as const, options: teamOptions(teams, '정하지 않음') }))} />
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

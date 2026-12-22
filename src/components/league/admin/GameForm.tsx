'use client'

import React, { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { callLeague } from '@/components/league/client'
import { ChampionIcon } from '@/components/league/GameView'
import { findTeam, teamStyle } from '@/components/league/team'
import type { GameDetail } from '@/lib/league/details'
import { DRAFT_STEPS, NO_BAN, championName, type ChampionData } from '@/lib/league/draft'
import { ROLE_LABEL, isStaff, type MatchView, type PlayerView, type Side, type TeamView } from '@/lib/league/types'
import { ActionButton } from './AdminConsole'

const DRAGONS = [['fire', '화염'], ['water', '바다'], ['earth', '대지'], ['air', '바람'], ['hextech', '마법공학'], ['chemtech', '화학공학'], ['elder', '장로']] as const
const COUNTS = [['towers', '타워'], ['barons', '바론'], ['heralds', '전령'], ['grubs', '유충'], ['inhibs', '억제기']] as const
const STATS = [['kills', 'K'], ['deaths', 'D'], ['assists', 'A'], ['cs', 'CS'], ['gold', '골드'], ['damage', '딜량']] as const
type StatKey = (typeof STATS)[number][0]
interface Row { playerId: string; championKey: string; values: Record<StatKey, string> }
type SideForm = { dragons: string[] } & Record<(typeof COUNTS)[number][0], string>

const text = (value: number | null | undefined) => (value ? String(value) : '')
const sum = (rows: Row[], key: StatKey) => rows.reduce((total, row) => total + (Number(row.values[key]) || 0), 0)

/** 사진이 1MB 업로드 제한을 넘지 않게 줄여서 위키 이미지 저장소에 올린다. */
async function uploadScreenshot(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / bitmap.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new Error('사진을 읽지 못했습니다.')
  const form = new FormData()
  form.append('file', new File([blob], 'scoreboard.jpg', { type: 'image/jpeg' }))
  const response = await fetch('/api/wiki/files/upload', { method: 'POST', body: form, credentials: 'include' })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || '사진을 올리지 못했습니다.')
  return data.url
}

/** '5 300' 처럼 한 줄에 분과 골드 차이(블루 − 레드)를 적는다. */
function parseTimeline(value: string) {
  return value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const match = line.match(/^(\d{1,3})\s*[:,\s]\s*([+-]?\d{1,6})$/)
    if (!match) throw new Error(`골드 차이의 '${line}' 줄을 읽을 수 없습니다. '5 300'처럼 적어 주세요.`)
    return { min: Number(match[1]), diff: Number(match[2]) }
  })
}

export function GameForm({ match, gameNo, teams, players, game, champions }: { match: MatchView & { blueTeamId: string; redTeamId: string }; gameNo: number; teams: TeamView[]; players: PlayerView[]; game: GameDetail | null; champions: ChampionData }) {
  const router = useRouter()
  const [blueTeamId, setBlueTeamId] = useState(game?.blueTeamId ?? match.blueTeamId)
  const redTeamId = blueTeamId === match.blueTeamId ? match.redTeamId : match.blueTeamId
  const teamOf = (side: Side) => (side === 'blue' ? blueTeamId : redTeamId)
  const [winnerTeamId, setWinner] = useState(game?.winnerTeamId ?? '')
  const [minutes, setMinutes] = useState(game?.durationSec ? String(Math.floor(game.durationSec / 60)) : '')
  const [seconds, setSeconds] = useState(game?.durationSec ? String(game.durationSec % 60) : '')
  const [totals, setTotals] = useState({ blueKills: text(game?.blueKills), redKills: text(game?.redKills), blueGold: text(game?.blueGold), redGold: text(game?.redGold) })
  const [firstBlood, setFirstBlood] = useState<string>(game?.objectives?.firstBlood ?? '')
  const [objectives, setObjectives] = useState<Record<Side, SideForm>>(() => {
    const side = (key: Side): SideForm => {
      const saved = game?.objectives?.[key]
      return { dragons: saved?.dragons ?? [], towers: text(saved?.towers), barons: text(saved?.barons), heralds: text(saved?.heralds), grubs: text(saved?.grubs), inhibs: text(saved?.inhibs) }
    }
    return { blue: side('blue'), red: side('red') }
  })
  const [draft, setDraft] = useState<Record<number, string>>(() => Object.fromEntries(game?.draft.map((action) => [action.order, action.championKey]) ?? []))
  const [current, setCurrent] = useState(() => DRAFT_STEPS.find((step) => !game?.draft.some((action) => action.order === step.order))?.order ?? 1)
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<Record<string, Row[]>>(() => Object.fromEntries([match.blueTeamId, match.redTeamId].map((teamId) => {
    const saved: Row[] = game?.stats.filter((line) => line.teamId === teamId).map((line) => ({
      playerId: line.playerId, championKey: line.championKey,
      values: { kills: String(line.kills), deaths: String(line.deaths), assists: String(line.assists), cs: text(line.cs), gold: text(line.gold), damage: text(line.damage) },
    })) ?? []
    // 처음에는 후보를 뺀 로스터를 포지션 순서로 채워 둔다
    const roster = players.filter((player) => player.teamId === teamId && player.isActive && !isStaff(player.role) && player.role !== 'SUB' && !saved.some((row) => row.playerId === player.id)).map((player) => player.id)
    const blanks = Array.from({ length: Math.max(0, 5 - saved.length) }, (_, index) => ({ playerId: saved.length ? '' : roster[index] ?? '', championKey: '', values: { kills: '', deaths: '', assists: '', cs: '', gold: '', damage: '' } }))
    return [teamId, [...saved, ...blanks]]
  })))
  const [timeline, setTimeline] = useState(game?.goldTimeline?.map((point) => `${point.min} ${point.diff}`).join('\n') ?? '')
  const [screenshotUrl, setScreenshot] = useState(game?.screenshotUrl ?? '')
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const used = new Set(Object.values(draft))
  const step = DRAFT_STEPS[current - 1]
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/\s/g, '')
    return champions.champions.filter((champion) => champion.name.replace(/\s/g, '').includes(needle) || champion.id.toLowerCase().includes(needle))
  }, [query, champions])
  const picksOf = (side: Side) => DRAFT_STEPS.filter((item) => item.side === side && item.type === 'pick' && draft[item.order]).map((item) => draft[item.order])

  const choose = (championKey: string) => {
    const next = { ...draft, [current]: championKey }
    setDraft(next)
    setQuery('')
    setCurrent(DRAFT_STEPS.find((item) => item.order > current && !next[item.order])?.order ?? DRAFT_STEPS.find((item) => !next[item.order])?.order ?? current)
  }
  const clearSlot = () => setDraft((value) => Object.fromEntries(Object.entries(value).filter(([order]) => Number(order) !== current)))
  const setSide = (side: Side, patch: Partial<SideForm>) => setObjectives((value) => ({ ...value, [side]: { ...value[side], ...patch } }))
  const setRow = (teamId: string, index: number, patch: Partial<Row>) => setRows((value) => ({ ...value, [teamId]: value[teamId].map((row, at) => (at === index ? { ...row, ...patch } : row)) }))

  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      setScreenshot(await uploadScreenshot(file))
      setMessage({ text: '사진을 올렸습니다. 세트 저장을 눌러야 반영됩니다.', error: false })
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : '사진을 올리지 못했습니다.', error: true })
    }
    setBusy(false)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      const lines = (teamId: string) => rows[teamId].filter((row) => row.playerId && (row.championKey || Object.values(row.values).some(Boolean)))
      const missing = [blueTeamId, redTeamId].flatMap(lines).find((row) => !row.championKey)
      if (missing) throw new Error(`${players.find((player) => player.id === missing.playerId)?.nickname} 선수의 챔피언을 골라 주세요.`)
      const body = {
        blueTeamId, winnerTeamId: winnerTeamId || null,
        durationSec: minutes || seconds ? Number(minutes || 0) * 60 + Number(seconds || 0) : null,
        // 팀 합계를 비워 두면 선수 기록을 더해 채운다
        blueKills: totals.blueKills || sum(lines(blueTeamId), 'kills'), redKills: totals.redKills || sum(lines(redTeamId), 'kills'),
        blueGold: totals.blueGold || sum(lines(blueTeamId), 'gold'), redGold: totals.redGold || sum(lines(redTeamId), 'gold'),
        objectives: { ...objectives, firstBlood: firstBlood || null },
        goldTimeline: parseTimeline(timeline), screenshotUrl: screenshotUrl || null,
        draft: Object.entries(draft).map(([order, championKey]) => ({ order: Number(order), championKey })),
        stats: [blueTeamId, redTeamId].flatMap(lines).map((row) => ({ playerId: row.playerId, championKey: row.championKey, ...row.values })),
      }
      setBusy(true)
      const result = await callLeague(`admin/matches/${match.id}/games/${gameNo}`, 'PUT', body)
      setMessage({ text: result.error ?? '세트를 저장했습니다.', error: Boolean(result.error) })
      if (!result.error) router.refresh()
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : '저장하지 못했습니다.', error: true })
    }
    setBusy(false)
  }
  const remove = async () => {
    const result = await callLeague(`admin/matches/${match.id}/games/${gameNo}`, 'DELETE')
    if (result.error) return result.error
    router.push('/league/admin')
    router.refresh()
    return undefined
  }

  const number = (label: string, value: string, set: (value: string) => void, max: number) => (
    <label className="lg-field">{label}<input className="lg-input lg-num" type="number" inputMode="numeric" min={0} max={max} value={value} onChange={(event) => set(event.target.value)} /></label>
  )
  const name = (side: Side) => findTeam(teams, teamOf(side))?.name ?? ''
  return (
    <form onSubmit={submit} className="lg-stack" style={{ gap: 20 }}>
      <section className="lg-panel lg-pad lg-form">
        <label className="lg-field">블루 진영 팀<select className="lg-input" value={blueTeamId} onChange={(event) => setBlueTeamId(event.target.value)}>{[match.blueTeamId, match.redTeamId].map((id) => <option key={id} value={id}>{findTeam(teams, id)?.name}</option>)}</select></label>
        <label className="lg-field">이긴 팀<select className="lg-input" value={winnerTeamId} onChange={(event) => setWinner(event.target.value)}><option value="">아직 진행 중</option>{[match.blueTeamId, match.redTeamId].map((id) => <option key={id} value={id}>{findTeam(teams, id)?.name}</option>)}</select></label>
        {number('경기 시간 (분)', minutes, setMinutes, 119)}
        {number('경기 시간 (초)', seconds, setSeconds, 59)}
      </section>

      <section className="lg-panel lg-pad lg-stack">
        <h2 className="lg-h2">밴픽</h2>
        {(['blue', 'red'] as const).map((side) => (
          <div key={side} className="lg-stack" style={{ ...teamStyle(teams, teamOf(side)), gap: 6 }}>
            <span className="lg-small lg-muted">{side === 'blue' ? '블루' : '레드'} · {name(side)}</span>
            <div className="lg-slots">
              {DRAFT_STEPS.filter((item) => item.side === side).sort((a, b) => Number(a.type === 'pick') - Number(b.type === 'pick') || a.order - b.order).map((item) => (
                <button key={item.order} type="button" className="lg-slot" aria-pressed={current === item.order} onClick={() => setCurrent(item.order)}>
                  <span className="lg-num lg-muted">{item.order} {item.type === 'ban' ? '밴' : '픽'}</span>
                  {draft[item.order] ? <ChampionIcon data={champions} id={draft[item.order]} size={36} /> : <span className="lg-champ" style={{ width: 36, height: 36 }} />}
                  <span>{draft[item.order] ? (draft[item.order] === NO_BAN ? '없음' : championName(champions, draft[item.order])) : '비어 있음'}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="lg-actions">
          <strong className="lg-num">{current}번째 · {step.side === 'blue' ? '블루' : '레드'} {step.type === 'ban' ? '밴' : '픽'}</strong>
          <input className="lg-input" style={{ width: 200 }} type="search" placeholder="챔피언 이름 검색" aria-label="챔피언 검색" value={query} onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              const first = results.find((champion) => !used.has(champion.id))
              if (query.trim() && first) choose(first.id)
            }} />
          {step.type === 'ban' && <button type="button" className="lg-btn lg-btn--sm" onClick={() => choose(NO_BAN)}>밴 없음</button>}
          {draft[current] && <button type="button" className="lg-btn lg-btn--sm" onClick={clearSlot}>이 칸 비우기</button>}
        </div>
        {champions.champions.length === 0 && <p className="lg-error">챔피언 목록을 받지 못했습니다. 잠시 뒤 새로고침해 주세요. 밴픽 없이도 나머지는 저장할 수 있습니다.</p>}
        <div className="lg-picker">
          {results.map((champion) => <button key={champion.id} type="button" disabled={used.has(champion.id)} onClick={() => choose(champion.id)}><ChampionIcon data={champions} id={champion.id} size={40} />{champion.name}</button>)}
        </div>
      </section>

      <section className="lg-panel lg-pad lg-stack">
        <h2 className="lg-h2">팀 지표</h2>
        <p className="lg-small lg-muted" style={{ margin: 0 }}>킬과 골드를 비워 두면 선수 기록을 더해 채웁니다.</p>
        {(['blue', 'red'] as const).map((side) => (
          <fieldset key={side} style={{ border: 0, padding: 0, margin: 0 }} className="lg-stack">
            <legend className="lg-small" style={{ padding: 0, fontWeight: 600 }}>{side === 'blue' ? '블루' : '레드'} · {name(side)}</legend>
            <div className="lg-form" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(92px,1fr))' }}>
              {number('킬', totals[`${side}Kills`], (value) => setTotals((all) => ({ ...all, [`${side}Kills`]: value })), 200)}
              {number('골드', totals[`${side}Gold`], (value) => setTotals((all) => ({ ...all, [`${side}Gold`]: value })), 300000)}
              {COUNTS.map(([key, label]) => <React.Fragment key={key}>{number(label, objectives[side][key], (value) => setSide(side, { [key]: value }), 30)}</React.Fragment>)}
            </div>
            <div className="lg-actions lg-small">
              <span className="lg-muted">용 {objectives[side].dragons.length}</span>
              {DRAGONS.map(([key, label]) => <button key={key} type="button" className="lg-btn lg-btn--sm" onClick={() => setSide(side, { dragons: [...objectives[side].dragons, key] })}>+ {label}</button>)}
              {objectives[side].dragons.length > 0 && <button type="button" className="lg-btn lg-btn--sm lg-btn--danger" onClick={() => setSide(side, { dragons: objectives[side].dragons.slice(0, -1) })}>마지막 용({DRAGONS.find(([key]) => key === objectives[side].dragons[objectives[side].dragons.length - 1])?.[1]}) 빼기</button>}
            </div>
          </fieldset>
        ))}
        <label className="lg-field" style={{ maxWidth: 220 }}>첫 킬<select className="lg-input" value={firstBlood} onChange={(event) => setFirstBlood(event.target.value)}><option value="">기록 안 함</option><option value="blue">{name('blue')}</option><option value="red">{name('red')}</option></select></label>
      </section>

      <section className="lg-panel lg-pad lg-stack">
        <h2 className="lg-h2">선수 기록</h2>
        {(['blue', 'red'] as const).map((side) => {
          const teamId = teamOf(side)
          return (
            <div key={side} className="lg-entry">
              <strong className="lg-small">{name(side)}</strong>
              <div className="lg-scroll">
                <table>
                  <thead><tr><th>선수</th><th>챔피언</th>{STATS.map(([key, label]) => <th key={key}>{label}</th>)}</tr></thead>
                  <tbody>
                    {rows[teamId].map((row, index) => (
                      <tr key={index}>
                        <td><select className="lg-input" aria-label={`${name(side)} ${index + 1}번 선수`} value={row.playerId} onChange={(event) => setRow(teamId, index, { playerId: event.target.value })}><option value="">-</option>{players.filter((player) => player.teamId === teamId && !isStaff(player.role) && (player.isActive || player.id === row.playerId)).map((player) => <option key={player.id} value={player.id}>{ROLE_LABEL[player.role]} {player.nickname}</option>)}</select></td>
                        <td>
                          <select className="lg-input" aria-label={`${name(side)} ${index + 1}번 챔피언`} value={row.championKey} onChange={(event) => setRow(teamId, index, { championKey: event.target.value })}>
                            <option value="">-</option>
                            {picksOf(side).length > 0 && <optgroup label="이 세트의 픽">{picksOf(side).map((id) => <option key={id} value={id}>{championName(champions, id)}</option>)}</optgroup>}
                            <optgroup label="전체">{champions.champions.filter((champion) => !picksOf(side).includes(champion.id)).map((champion) => <option key={champion.id} value={champion.id}>{champion.name}</option>)}</optgroup>
                          </select>
                        </td>
                        {STATS.map(([key, label]) => <td key={key} className="n"><input className="lg-input lg-num" type="number" inputMode="numeric" min={0} aria-label={`${name(side)} ${index + 1}번 ${label}`} value={row.values[key]} onChange={(event) => setRow(teamId, index, { values: { ...row.values, [key]: event.target.value } })} /></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        })}
      </section>

      <section className="lg-panel lg-pad lg-form">
        <label className="lg-field lg-form__wide">골드 차이 (선택, 한 줄에 &lsquo;분 차이&rsquo;. 블루가 앞서면 +, 레드가 앞서면 -)<textarea className="lg-input lg-num" rows={4} placeholder={'5 300\n10 -1200'} value={timeline} onChange={(event) => setTimeline(event.target.value)} /></label>
        <label className="lg-field">스코어보드 사진<input className="lg-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void upload(event.target.files?.[0])} /></label>
        {screenshotUrl && <div className="lg-actions"><a className="lg-link" href={screenshotUrl} target="_blank" rel="noopener noreferrer">올린 사진 보기</a><button type="button" className="lg-btn lg-btn--sm" onClick={() => setScreenshot('')}>빼기</button></div>}
      </section>

      <div className="lg-actions">
        <button className="lg-btn lg-btn--main" disabled={busy}>세트 저장</button>
        {game && <ActionButton label="세트 삭제" danger confirm={`${gameNo}세트 기록을 지울까요? 되돌릴 수 없습니다.`} onAction={remove} />}
        {message && <span role="status" className={message.error ? 'lg-error' : 'lg-small lg-muted'}>{message.text}</span>}
      </div>
    </form>
  )
}

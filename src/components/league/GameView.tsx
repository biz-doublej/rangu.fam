'use client'

import React, { useState } from 'react'
import type { GameDetail } from '@/lib/league/details'
import { NO_BAN, championIcon, championName, type ChampionData } from '@/lib/league/draft'
import { formatDuration } from '@/lib/league/time'
import { EMPTY_SIDE_OBJECTIVES, type PlayerView, type Side, type TeamView } from '@/lib/league/types'
import { GoldDiffChart } from './GoldDiffChart'
import { TeamMark, findTeam, teamStyle } from './team'

const SIDE_LABEL: Record<Side, string> = { blue: '블루', red: '레드' }
const SIDES: Side[] = ['blue', 'red']
const ratio = (kills: number, deaths: number, assists: number) => ((kills + assists) / Math.max(deaths, 1)).toFixed(1)

export function ChampionIcon({ data, id, size = 36 }: { data: ChampionData; id: string; size?: number }) {
  const name = id === NO_BAN ? '밴 없음' : championName(data, id)
  if (id === NO_BAN || !data.version) return <span className="lg-champ lg-champ--none" style={{ width: size, height: size }} title={name}>{id === NO_BAN ? '-' : name.slice(0, 2)}</span>
  return <img className="lg-champ" src={championIcon(data.version, id)} alt={name} title={name} width={size} height={size} loading="lazy" />
}

/** 밴픽 보드. 숫자는 드래프트에서 고른 순서다. */
export function DraftBoard({ game, teams, players, champions }: { game: GameDetail; teams: TeamView[]; players: PlayerView[]; champions: ChampionData }) {
  if (!game.draft.length) return null
  return (
    <section>
      <h3 className="lg-h3">밴픽</h3>
      <div className="lg-draft">
        {SIDES.map((side) => {
          const teamId = side === 'blue' ? game.blueTeamId : game.redTeamId
          const actions = game.draft.filter((action) => action.side === side)
          return (
            <div key={side} className="lg-panel lg-draft__side" style={teamStyle(teams, teamId)}>
              <div className="lg-teamcell"><TeamMark teams={teams} teamId={teamId} /><span>{findTeam(teams, teamId)?.name}</span><span className="lg-small lg-muted">{SIDE_LABEL[side]}</span></div>
              <ul className="lg-draft__bans" aria-label="밴">
                {actions.filter((action) => action.type === 'ban').map((action) => <li key={action.order}><ChampionIcon data={champions} id={action.championKey} size={32} /><span className="lg-num">{action.order}</span></li>)}
              </ul>
              <ol className="lg-draft__picks" aria-label="픽">
                {actions.filter((action) => action.type === 'pick').map((action) => (
                  <li key={action.order}>
                    <span className="lg-num lg-muted lg-small">{action.order}</span>
                    <ChampionIcon data={champions} id={action.championKey} size={40} />
                    <span><strong>{championName(champions, action.championKey)}</strong><br /><span className="lg-small lg-muted">{players.find((player) => player.id === action.playerId)?.nickname}</span></span>
                  </li>
                ))}
              </ol>
            </div>
          )
        })}
      </div>
    </section>
  )
}

const DRAGON_LABEL: Record<string, string> = { fire: '화염', water: '바다', earth: '대지', air: '바람', hextech: '마법공학', chemtech: '화학공학', elder: '장로' }

/** 두 팀의 핵심 지표를 마주 놓는다. 앞선 쪽을 굵게 쓴다. */
export function ObjectiveStrip({ game, teams }: { game: GameDetail; teams: TeamView[] }) {
  const blue = game.objectives?.blue ?? EMPTY_SIDE_OBJECTIVES
  const red = game.objectives?.red ?? EMPTY_SIDE_OBJECTIVES
  const dragons = (list: string[]) => list.map((item) => DRAGON_LABEL[item] ?? item).join(', ')
  const rows: Array<[string, number, number, string?, string?]> = [
    ['킬', game.blueKills, game.redKills],
    ['골드', game.blueGold, game.redGold],
    ['타워', blue.towers, red.towers],
    ['용', blue.dragons.length, red.dragons.length, dragons(blue.dragons), dragons(red.dragons)],
    ['바론', blue.barons, red.barons],
    ['전령', blue.heralds, red.heralds],
    ['유충', blue.grubs, red.grubs],
    ['억제기', blue.inhibs, red.inhibs],
  ]
  return (
    <section>
      <h3 className="lg-h3">핵심 지표</h3>
      <table className="lg-panel lg-versus">
        <thead><tr><th scope="col"><TeamMark teams={teams} teamId={game.blueTeamId} /><span className="sr-only">{findTeam(teams, game.blueTeamId)?.name}</span></th><td /><th scope="col"><TeamMark teams={teams} teamId={game.redTeamId} /><span className="sr-only">{findTeam(teams, game.redTeamId)?.name}</span></th></tr></thead>
        <tbody>
          {rows.map(([label, left, right, leftNote, rightNote]) => (
            <tr key={label}>
              <td className={left > right ? 'is-ahead' : ''}>{left.toLocaleString('ko-KR')}{leftNote && <span className="lg-small lg-muted lg-versus__note">{leftNote}</span>}</td>
              <th scope="row">{label}</th>
              <td className={right > left ? 'is-ahead' : ''}>{right.toLocaleString('ko-KR')}{rightNote && <span className="lg-small lg-muted lg-versus__note">{rightNote}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function StatsTable({ game, teams, players, champions }: { game: GameDetail; teams: TeamView[]; players: PlayerView[]; champions: ChampionData }) {
  if (!game.stats.length) return null
  const order = (playerId: string) => players.findIndex((player) => player.id === playerId)
  return (
    <section>
      <h3 className="lg-h3">선수 기록</h3>
      <div className="lg-panel lg-scroll">
        <table className="lg-table">
          <thead><tr><th className="l">선수</th><th>K / D / A</th><th>KDA</th><th>CS</th><th>골드</th><th>딜량</th></tr></thead>
          {[game.blueTeamId, game.redTeamId].map((teamId) => (
            <tbody key={teamId} style={teamStyle(teams, teamId)}>
              {game.stats.filter((line) => line.teamId === teamId).sort((a, b) => order(a.playerId) - order(b.playerId)).map((line) => (
                <tr key={line.playerId} className="lg-statrow">
                  <td className="l"><span className="lg-teamcell"><ChampionIcon data={champions} id={line.championKey} size={30} /><span>{players.find((player) => player.id === line.playerId)?.nickname ?? '-'}</span></span></td>
                  <td>{line.kills} / {line.deaths} / {line.assists}</td>
                  <td>{ratio(line.kills, line.deaths, line.assists)}</td>
                  <td>{line.cs || '-'}</td>
                  <td>{line.gold ? line.gold.toLocaleString('ko-KR') : '-'}</td>
                  <td>{line.damage ? line.damage.toLocaleString('ko-KR') : '-'}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  )
}

/** 세트 탭과 세트별 상세 */
export function GameTabs({ games, teams, players, champions }: { games: GameDetail[]; teams: TeamView[]; players: PlayerView[]; champions: ChampionData }) {
  const [selected, setSelected] = useState(games[0]?.gameNo)
  const game = games.find((item) => item.gameNo === selected) ?? games[0]
  if (!game) return <p className="lg-empty">세트 기록이 아직 없습니다.</p>
  const winner = findTeam(teams, game.winnerTeamId)
  return (
    <div className="lg-stack" style={{ gap: 24 }}>
      <div className="lg-actions">
        {games.length > 1 && games.map((item) => <button key={item.id} type="button" className={`lg-btn lg-btn--sm ${item.id === game.id ? 'lg-btn--main' : ''}`} aria-pressed={item.id === game.id} onClick={() => setSelected(item.gameNo)}>{item.gameNo}세트</button>)}
        <span className="lg-num">{winner ? <><strong>{winner.name}</strong> 승리</> : '진행 중'}{game.durationSec !== null && ` · ${formatDuration(game.durationSec)}`}</span>
        {game.screenshotUrl && <a className="lg-link" href={game.screenshotUrl} target="_blank" rel="noopener noreferrer">스코어보드 사진</a>}
      </div>
      <DraftBoard game={game} teams={teams} players={players} champions={champions} />
      <ObjectiveStrip game={game} teams={teams} />
      {game.goldTimeline && <GoldDiffChart points={game.goldTimeline} teams={teams} blueTeamId={game.blueTeamId} redTeamId={game.redTeamId} />}
      <StatsTable game={game} teams={teams} players={players} champions={champions} />
    </div>
  )
}

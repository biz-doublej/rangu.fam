import React from 'react'
import type { TeamView } from '@/lib/league/types'

const LETTERS = ['a', 'b', 'c'] as const
const HEX = /^#[0-9a-f]{6}$/i

/** 팀 컬러 토큰 정의. 3팀이므로 a/b/c 세 개다. */
export function teamTokensCss(teams: TeamView[]): string {
  const block = (pick: (team: TeamView) => string) =>
    LETTERS.map((letter, index) => {
      const color = teams[index] ? pick(teams[index]) : ''
      return `--league-team-${letter}:${HEX.test(color) ? color : '#8B93A1'};`
    }).join('')
  return `.lg{${block((team) => team.colorDark)}}:root[data-league-color='light'] .lg{${block((team) => team.color)}}`
}

/** 팀 id 로 컬러 토큰을 고른다. 대진 미정이면 중립색 */
export function teamColor(teams: TeamView[], teamId: string | null): string {
  const letter = LETTERS[teams.findIndex((team) => team.id === teamId)]
  return letter ? `var(--league-team-${letter})` : 'var(--wiki-rule-strong)'
}
export const teamStyle = (teams: TeamView[], teamId: string | null) => ({ '--team': teamColor(teams, teamId) }) as React.CSSProperties

export const findTeam = (teams: TeamView[], teamId: string | null) => teams.find((team) => team.id === teamId) ?? null

export function TeamMark({ teams, teamId, large = false }: { teams: TeamView[]; teamId: string | null; large?: boolean }) {
  const team = findTeam(teams, teamId)
  const size = large ? 'lg-mark--lg' : ''
  if (!team) return <span className={`lg-mark lg-mark--tbd ${size}`} aria-hidden>?</span>
  return (
    <span className={`lg-mark ${size}`} style={teamStyle(teams, teamId)} aria-hidden>
      {team.emblemUrl ? <img src={team.emblemUrl} alt="" /> : team.shortName}
    </span>
  )
}

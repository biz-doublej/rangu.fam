/** 대회(/league) 공용 타입과 기본 규칙. DB·React 의존 없음 — 서버와 클라이언트가 같이 쓴다. */

export type SeasonStatus = 'draft' | 'regular' | 'playoffs' | 'done'
export type MatchStage = 'regular' | 'semi' | 'final' | 'event'
export type MatchStatus = 'scheduled' | 'live' | 'done' | 'canceled'
export type PlayerRole = 'TOP' | 'JGL' | 'MID' | 'ADC' | 'SUP' | 'SUB'
export type Side = 'blue' | 'red'
export type MarketKind = 'winner' | 'first_blood' | 'duration_30' | 'score'
export type MarketStatus = 'open' | 'locked' | 'settled' | 'void'
export type ClipProvider = 'youtube' | 'chzzk' | 'soop'

export const SEASON_STATUSES: SeasonStatus[] = ['draft', 'regular', 'playoffs', 'done']
export const MATCH_STAGES: MatchStage[] = ['regular', 'semi', 'final', 'event']
export const MATCH_STATUSES: MatchStatus[] = ['scheduled', 'live', 'done', 'canceled']
export const PLAYER_ROLES: PlayerRole[] = ['TOP', 'JGL', 'MID', 'ADC', 'SUP', 'SUB']
export const MARKET_KINDS: MarketKind[] = ['winner', 'first_blood', 'duration_30', 'score']

export const ROLE_LABEL: Record<PlayerRole, string> = {
  TOP: '탑', JGL: '정글', MID: '미드', ADC: '원딜', SUP: '서폿', SUB: '후보',
}
export const STAGE_LABEL: Record<MatchStage, string> = {
  regular: '예선', semi: '플레이오프', final: '결승', event: '이벤트',
}
export const STATUS_LABEL: Record<MatchStatus, string> = {
  scheduled: '예정', live: 'LIVE', done: '종료', canceled: '취소',
}
export const MARKET_LABEL: Record<MarketKind, string> = {
  winner: '승리 팀', first_blood: '첫 킬 팀 (1세트)', duration_30: '1세트 30분 이상', score: '세트 스코어',
}

export const matchTitle = (match: Pick<MatchView, 'label' | 'stage' | 'round'>) =>
  match.label || (match.stage === 'regular' ? `예선 ${match.round}경기` : match.stage === 'event' ? `이벤트 ${match.round}경기` : STAGE_LABEL[match.stage])

/** 동점일 때 차례로 보는 기준 */
export type Tiebreaker = 'set_diff' | 'head_to_head' | 'avg_duration' | 'manual'
export const TIEBREAKERS: Tiebreaker[] = ['set_diff', 'head_to_head', 'avg_duration', 'manual']
export const TIEBREAKER_LABEL: Record<Tiebreaker, string> = {
  set_diff: '세트 득실', head_to_head: '승자승', avg_duration: '평균 경기 시간이 짧은 팀', manual: '운영진 결정',
}

export interface LeagueRules {
  pointsWin: number
  pointsLoss: number
  tiebreakers: Tiebreaker[]
  bestOf: { regular: number; semi: number; final: number }
  /** 'manual' 기준에서 쓰는 순서(팀 id). 앞이 높은 순위 */
  manualOrder: string[]
  /** 이벤트 경기 1승이 종합 순위에 더하는 점수 */
  eventPointsWin: number
  /** 승부예측 포인트 */
  points: { signup: number; daily: number; minStake: number }
}

export const DEFAULT_RULES: LeagueRules = {
  pointsWin: 3,
  pointsLoss: 0,
  tiebreakers: ['set_diff', 'head_to_head', 'avg_duration', 'manual'],
  bestOf: { regular: 1, semi: 3, final: 5 },
  manualOrder: [],
  eventPointsWin: 1,
  points: { signup: 1000, daily: 50, minStake: 10 },
}

/** 저장된 규칙에 빠진 값이 있으면 기본값으로 채운다. */
export function withDefaultRules(rules: Partial<LeagueRules> | null | undefined): LeagueRules {
  return {
    ...DEFAULT_RULES,
    ...rules,
    bestOf: { ...DEFAULT_RULES.bestOf, ...rules?.bestOf },
    points: { ...DEFAULT_RULES.points, ...rules?.points },
  }
}

export interface SideObjectives {
  dragons: string[]
  heralds: number
  grubs: number
  barons: number
  towers: number
  inhibs: number
}
export interface MatchObjectives {
  blue: SideObjectives
  red: SideObjectives
  firstBlood?: Side | null
}
export const EMPTY_SIDE_OBJECTIVES: SideObjectives = { dragons: [], heralds: 0, grubs: 0, barons: 0, towers: 0, inhibs: 0 }

/** diff 는 블루 골드 − 레드 골드 */
export interface GoldPoint { min: number; diff: number }
export interface MarketOption { key: string; label: string }
export interface TierInfo { tier: string; rank: string; lp: number }

// ── 화면용(직렬화된) 모양. 날짜는 ISO 문자열이다. ─────────────────────
export interface SeasonView {
  id: string
  slug: string
  name: string
  status: SeasonStatus
  rules: LeagueRules
  startsAt: string | null
  endsAt: string | null
}
export interface TeamView {
  id: string
  slug: string
  name: string
  shortName: string
  color: string
  colorDark: string
  emblemUrl: string | null
  motto: string | null
  intro: string | null
  sortOrder: number
}
export interface PlayerView {
  id: string
  teamId: string
  nickname: string
  riotId: string | null
  role: PlayerRole
  isCaptain: boolean
  tier: TierInfo | null
  mostChamps: string[]
}
export interface GameSummary {
  id: string
  matchId: string
  gameNo: number
  blueTeamId: string
  redTeamId: string
  winnerTeamId: string | null
  durationSec: number | null
}
export interface MatchView {
  id: string
  stage: MatchStage
  round: number
  label: string | null
  blueTeamId: string | null
  redTeamId: string | null
  bestOf: number
  scheduledAt: string | null
  status: MatchStatus
  winnerTeamId: string | null
  scoreBlue: number
  scoreRed: number
  streamUrl: string | null
  discordUrl: string | null
  finalizedAt: string | null
  games: GameSummary[]
}
export interface LeagueBundle {
  season: SeasonView
  teams: TeamView[]
  players: PlayerView[]
  matches: MatchView[]
}

import { GAMES, type GameInfo } from './games'
import type { GameId } from './rewards'

/** 로비 건물의 한 층 */
export interface LobbyFloor {
  no: string
  title: string
  note: string
  category: GameInfo['category']
  games: GameInfo[]
}

const FLOORS: Omit<LobbyFloor, 'games'>[] = [
  { no: '3F', title: '아케이드', note: '혼자 하는 게임. 기록은 서버가 다시 실행해 확인해요.', category: '아케이드' },
  { no: '2F', title: '파티룸', note: '3~8명. 방을 만들고 코드를 보내요.', category: '파티' },
  { no: '1F', title: '보드방', note: '턴제 게임과 도구. 사다리는 방 없이 바로 해요.', category: '보드' },
]

/** 위층부터 3F(아케이드) → 2F(파티) → 1F(보드) */
export function lobbyFloors(games: GameInfo[] = GAMES): LobbyFloor[] {
  return FLOORS.map((floor) => ({ ...floor, games: games.filter((game) => game.category === floor.category) }))
}

/** 방이 필요한 게임은 방 만들기 화면으로, 나머지는 게임 화면으로 보낸다. */
export function gameLink(game: GameInfo): string {
  if (game.href === '#rooms') return `/wiki/game/room/new?game=${game.id}`
  return game.href ?? '/wiki/game'
}

/** 오늘 게임 보상 게이지: count 칸 중 몇 칸이 찼는지 (조금이라도 받았으면 최소 1칸) */
export function gaugeSegments(earned: number, cap: number, count = 15): boolean[] {
  const ratio = cap > 0 ? Math.min(1, Math.max(0, earned / cap)) : 0
  const filled = earned > 0 ? Math.max(1, Math.round(ratio * count)) : 0
  return Array.from({ length: count }, (_, index) => index < filled)
}

export type StampState = 'stamped' | 'today' | 'empty' | 'bonus'

/** 7칸 출석 도장판. 7일째 칸은 연속 출석 보너스 칸이다. */
export function stampStates(streakDays: number, checkedInToday: boolean): StampState[] {
  const days = Math.max(0, Math.floor(streakDays))
  // 7일을 채우고 오늘 아직이면 새 판을 먼저 보여 준다 (출석하면 1칸이 찍힌다)
  const stamped = days === 0 || (days % 7 === 0 && !checkedInToday) ? 0 : ((days - 1) % 7) + 1
  return Array.from({ length: 7 }, (_, index) => {
    if (index < stamped) return 'stamped'
    if (index === stamped && !checkedInToday) return 'today'
    return index === 6 ? 'bonus' : 'empty'
  })
}

/** 카드 4×4 도트 그림. X=대표색, o=포인트색, .=빈칸 */
export interface Pictogram {
  rows: [string, string, string, string]
  main: string
  accent: string
  /** 간판 띠 글자색 */
  ink: string
}

export const PICTOGRAMS: Record<GameId, Pictogram> = {
  claw: { rows: ['.XX.', '..X.', '.oo.', 'X..X'], main: '#FF8DB8', accent: '#FFFFFF', ink: '#1E1A2E' },
  tetris: { rows: ['....', '.o..', 'ooX.', 'XXXX'], main: '#6E8CFF', accent: '#FFC531', ink: '#FFFFFF' },
  climb: { rows: ['..oo', '..o.', '.XX.', 'XX..'], main: '#2FB27A', accent: '#FFC531', ink: '#FFFFFF' },
  quiz: { rows: ['.XX.', 'X..X', '..X.', '..o.'], main: '#FFC531', accent: '#D33447', ink: '#1E1A2E' },
  liar: { rows: ['.XX.', 'XooX', 'XXXX', '.XX.'], main: '#9B7BF2', accent: '#FFC531', ink: '#FFFFFF' },
  catchmind: { rows: ['...X', '..X.', '.X..', 'o...'], main: '#FF934A', accent: '#1E1A2E', ink: '#1E1A2E' },
  omok: { rows: ['XoXo', 'oXoX', 'XoXo', 'oXoX'], main: '#3A3350', accent: '#FFFFFF', ink: '#FFFFFF' },
  yut: { rows: ['X.X.', 'X.X.', 'X.X.', 'XoXo'], main: '#D46A43', accent: '#FFC531', ink: '#FFFFFF' },
  ladder: { rows: ['X..X', 'XooX', 'X..X', 'XooX'], main: '#64CDE3', accent: '#FFFFFF', ink: '#1E1A2E' },
}

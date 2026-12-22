import { describe, expect, it } from 'vitest'
import { championStats, headToHead, playerTotals, type StatGame } from './stats'
import type { MatchView } from './types'

const match = (blueTeamId: string, redTeamId: string, scoreBlue: number, scoreRed: number, extra: Partial<MatchView> = {}) =>
  ({ stage: 'regular', status: 'done', blueTeamId, redTeamId, scoreBlue, scoreRed, winnerTeamId: scoreBlue > scoreRed ? blueTeamId : redTeamId, ...extra }) as MatchView
const game = (blueTeamId: string, redTeamId: string, draft: string[], stats: StatGame['stats'] = []): StatGame => ({
  matchId: 'm', blueTeamId, redTeamId, stats,
  draft: draft.map((item) => { const [side, type, championKey] = item.split(' '); return { side: side as 'blue', type: type as 'ban', championKey } }),
})

describe('headToHead', () => {
  it('진영과 상관없이 상대별 전적을 세고 이벤트·미완료·부전승 경기는 뺀다', () => {
    const matches = [match('a', 'b', 1, 0), match('b', 'a', 2, 1, { stage: 'semi' }), match('a', 'b', 1, 0, { stage: 'event' }), match('a', 'b', 0, 0, { status: 'live' }), match('b', 'c', 1, 0), match('a', 'b', 0, 0, { stage: 'final', outcome: 'walkover' })]
    expect(headToHead('a', ['b', 'c'], matches)).toEqual([
      { opponentId: 'b', wins: 1, losses: 1, setsWon: 2, setsLost: 2 },
      { opponentId: 'c', wins: 0, losses: 0, setsWon: 0, setsLost: 0 },
    ])
  })
})
describe('championStats', () => {
  it('상대가 한 밴과 우리 픽을 세트 진영 기준으로 센다', () => {
    const games = [game('a', 'b', ['red ban Ahri', 'blue ban Jax', 'blue pick Ashe', 'red ban None']), game('b', 'a', ['blue ban Ahri', 'red pick Ashe', 'blue pick Lux', 'blue ban Zed']), game('b', 'c', ['blue ban Ahri'])]
    expect(championStats('a', games)).toEqual({ bannedAgainst: [{ championKey: 'Ahri', count: 2 }, { championKey: 'Zed', count: 1 }], picked: [{ championKey: 'Ashe', count: 2 }] })
  })
})
describe('playerTotals', () => {
  it('KDA 를 합계로 낸다. 데스가 0이면 1로 나눈다', () => {
    const line = (kills: number, deaths: number, assists: number) => ({ playerId: 'p', kills, deaths, assists })
    expect(playerTotals('p', [game('a', 'b', [], [line(2, 2, 3)]), game('a', 'b', [], [line(4, 1, 3)])])).toMatchObject({ games: 2, kda: 4 })
    expect(playerTotals('p', [game('a', 'b', [], [line(2, 0, 3)])])?.kda).toBe(5)
    expect(playerTotals('x', [])).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { canSettle, marketResult, refundBets, reversePayouts, settleBets, type Bet } from './settle'

const bet = (userId: string, optionKey: string, stake: number): Bet => ({ userId, optionKey, stake })
const amounts = (payouts: Array<{ userId: string; amount: number }>) => Object.fromEntries(payouts.map((item) => [item.userId, item.amount]))

describe('settleBets', () => {
  it('총액을 맞힌 사람들이 건 비율대로 나눈다', () => {
    const result = settleBets([bet('a', 'A', 100), bet('b', 'A', 300), bet('c', 'B', 400)], 'A')
    expect(result).toMatchObject({ reason: 'payout', burned: 0 })
    expect(amounts(result.payouts)).toEqual({ a: 200, b: 600 })
  })
  it('소수점은 버리고 남은 포인트를 소각한다', () => {
    const result = settleBets([bet('a', 'A', 10), bet('b', 'A', 10), bet('c', 'A', 10), bet('d', 'B', 11)], 'A')
    expect(amounts(result.payouts)).toEqual({ a: 13, b: 13, c: 13 })
    expect(result.burned).toBe(2)
  })
  it('모두 맞히면 건 만큼 돌려받는다', () => {
    expect(amounts(settleBets([bet('a', 'A', 30), bet('b', 'A', 70)], 'A').payouts)).toEqual({ a: 30, b: 70 })
  })
  it('아무도 못 맞히면 전원 환불한다', () => {
    const result = settleBets([bet('a', 'A', 30), bet('b', 'A', 70)], 'B')
    expect(result).toMatchObject({ reason: 'refund', burned: 0 })
    expect(amounts(result.payouts)).toEqual({ a: 30, b: 70 })
  })
  it('베팅이 없으면 지급도 없다', () => {
    expect(settleBets([], 'A').payouts).toEqual([])
  })
  it('어떤 경우에도 걸린 것보다 많이 지급하지 않는다', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const bets = Array.from({ length: (seed % 7) + 1 }, (_, index) => bet(`u${index}`, (seed * (index + 3)) % 3 ? 'A' : 'B', ((seed * 37 * (index + 1)) % 991) + 10))
      const total = bets.reduce((sum, item) => sum + item.stake, 0)
      const result = settleBets(bets, 'A')
      const paid = result.payouts.reduce((sum, item) => sum + item.amount, 0)
      expect(paid + result.burned).toBe(total)
      expect(result.burned).toBeGreaterThanOrEqual(0)
      expect(result.burned).toBeLessThan(Math.max(bets.length, 1))
    }
  })
  it('큰 포인트도 정확히 나눈다', () => {
    const result = settleBets([bet('a', 'A', 2_000_000_001), bet('b', 'B', 2_000_000_000)], 'A')
    expect(amounts(result.payouts)).toEqual({ a: 4_000_000_001 })
  })
})

describe('환불과 정정', () => {
  it('취소하면 건 포인트를 그대로 돌려준다', () => {
    expect(amounts(refundBets([bet('a', 'A', 10), bet('b', 'B', 20)]))).toEqual({ a: 10, b: 20 })
  })
  it('정정하면 배당을 거두고 건 포인트를 돌려준다', () => {
    const settled = [{ ...bet('a', 'A', 100), payout: 200 }, { ...bet('b', 'B', 100), payout: 0 }, { ...bet('c', 'B', 50), payout: 50 }]
    expect(amounts(reversePayouts(settled))).toEqual({ a: -100, b: 100 })
  })
})

describe('canSettle', () => {
  it('이미 정산했거나 취소된 마켓은 다시 정산하지 않는다', () => {
    expect([canSettle('open', null), canSettle('locked', null), canSettle('void', 'correction')]).toEqual([true, true, true])
    expect([canSettle('settled', null), canSettle('void', 'canceled'), canSettle('void', null)]).toEqual([false, false, false])
  })
})

describe('marketResult', () => {
  const match = { winnerTeamId: 'A', scoreBlue: 2, scoreRed: 1 }
  const game = { gameNo: 1, blueTeamId: 'B', redTeamId: 'A', durationSec: 1800, firstBlood: 'red' as const }
  it('경기 기록에서 정답을 구한다', () => {
    expect(marketResult('winner', match, [])).toBe('A')
    expect(marketResult('score', match, [])).toBe('2-1')
    expect(marketResult('duration_30', match, [game])).toBe('yes')
    expect(marketResult('duration_30', match, [{ ...game, durationSec: 1799 }])).toBe('no')
    expect(marketResult('first_blood', match, [game])).toBe('A')
  })
  it('기록이 없으면 정하지 않는다', () => {
    expect(marketResult('duration_30', match, [])).toBeNull()
    expect(marketResult('first_blood', match, [{ ...game, firstBlood: null }])).toBeNull()
  })
})

import type { MarketKind, MarketStatus, MatchView } from './types'

/** 승부예측 정산 계산. DB 를 모르는 순수 함수만 둔다. */
export interface Bet {
  userId: string
  optionKey: string
  stake: number
}
export interface Payout {
  userId: string
  amount: number
}
export interface Settlement {
  /** 'refund' 는 아무도 못 맞혀 전원 돌려주는 경우 */
  reason: 'payout' | 'refund'
  payouts: Payout[]
  /** 나누고 남아 사라지는 포인트 */
  burned: number
}

/**
 * 패리뮤추얼 정산: 걸린 포인트 전부를 맞힌 사람들이 건 비율대로 나눈다.
 * 소수점은 버리고 남은 포인트는 소각한다. 맞힌 사람이 없으면 전원 환불한다.
 */
export function settleBets(bets: Bet[], resultKey: string): Settlement {
  const winners = bets.filter((bet) => bet.optionKey === resultKey)
  if (winners.length === 0) return { reason: 'refund', payouts: refundBets(bets), burned: 0 }
  const total = bets.reduce((sum, bet) => sum + bet.stake, 0)
  const winning = winners.reduce((sum, bet) => sum + bet.stake, 0)
  const payouts = winners.map((bet) => ({ userId: bet.userId, amount: shareOf(total, bet.stake, winning) }))
  return { reason: 'payout', payouts, burned: total - payouts.reduce((sum, item) => sum + item.amount, 0) }
}

/** floor(total × stake ÷ winning). 곱이 2^53 을 넘을 수 있어 BigInt 로 계산한다. */
function shareOf(total: number, stake: number, winning: number): number {
  return Number((BigInt(total) * BigInt(stake)) / BigInt(winning))
}

export function refundBets(bets: Bet[]): Payout[] {
  return bets.map((bet) => ({ userId: bet.userId, amount: bet.stake }))
}

/**
 * 정산을 없던 일로 되돌리는 금액: 건 포인트를 돌려주고 이미 받은 배당을 거둔다.
 * 배당이 건 포인트보다 컸으면 음수다.
 */
export function reversePayouts(bets: Array<Bet & { payout: number | null }>): Payout[] {
  return bets.map((bet) => ({ userId: bet.userId, amount: bet.stake - (bet.payout ?? 0) })).filter((item) => item.amount !== 0)
}

/** 같은 마켓을 두 번 정산하지 않는다. 결과 정정으로 무효가 된 마켓만 다시 정산할 수 있다. */
export function canSettle(status: MarketStatus, voidReason: string | null): boolean {
  return status === 'open' || status === 'locked' || (status === 'void' && voidReason === 'correction')
}

type ResultGame = { gameNo: number; blueTeamId: string; redTeamId: string; durationSec: number | null; firstBlood?: 'blue' | 'red' | null }
type ResultMatch = Pick<MatchView, 'winnerTeamId' | 'scoreBlue' | 'scoreRed'>

/** 경기 기록으로 마켓의 정답을 구한다. 기록이 없어 알 수 없으면 null (운영진이 직접 정산한다). */
export function marketResult(kind: MarketKind, match: ResultMatch, games: ResultGame[]): string | null {
  const first = games.find((game) => game.gameNo === 1)
  if (kind === 'winner') return match.winnerTeamId
  if (kind === 'score') return `${match.scoreBlue}-${match.scoreRed}`
  if (kind === 'duration_30') return first?.durationSec ? (first.durationSec >= 1800 ? 'yes' : 'no') : null
  return first?.firstBlood ? (first.firstBlood === 'blue' ? first.blueTeamId : first.redTeamId) : null
}

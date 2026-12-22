import { describe, expect, it } from 'vitest'
import { finalPlacing, finalistCount, matchScore, planBracket, setsToWin, type BracketMatch } from './bracket'
import { computeStandings, type StandingsMatch } from './standings'
import { DEFAULT_RULES } from './types'

type Played = StandingsMatch & BracketMatch
const played = (winner: string, loser: string, extra: Partial<Played> = {}): Played => ({
  stage: 'regular', round: 1, status: 'done', blueTeamId: winner, redTeamId: loser, winnerTeamId: winner, scoreBlue: 2, scoreRed: 0, ...extra,
})
/** 앞 팀이 뒤 팀을 모두 이긴 정규 리그 */
const ladder = (teams: string) => Array.from(teams).flatMap((winner, index) => Array.from(teams.slice(index + 1)).map((loser) => played(winner, loser)))
const plan = (teams: string, matches: Played[], finalists: string[] = []) => planBracket(computeStandings(Array.from(teams), matches, DEFAULT_RULES), matches, finalists)
const pair = (blueTeamId: string | null, redTeamId: string | null) => ({ blueTeamId, redTeamId })

describe('planBracket', () => {
  it('참가팀 수로 진출팀 수를 정한다', () => {
    expect([2, 3, 4, 5, 8, 9].map(finalistCount)).toEqual([2, 2, 2, 4, 4, null])
  })
  it('정규 리그가 남아 있으면 대진을 정하지 않는다', () => {
    expect(plan('ABC', [])).toMatchObject({ ready: false, blockedBy: 'regular_unfinished', semis: [] })
    expect(plan('ABC', [...ladder('ABC'), played('A', 'B', { status: 'scheduled', winnerTeamId: null })]).ready).toBe(false)
    expect(plan('ABC', [...ladder('ABC'), played('A', 'B', { status: 'canceled', winnerTeamId: null })]).ready).toBe(true)
  })
  it('네 팀까지는 상위 두 팀이 바로 결승을 치른다', () => {
    expect(plan('ABCD', ladder('ABCD'))).toEqual({ ready: true, blockedBy: null, size: 2, seeds: ['A', 'B'], semis: [], final: pair('A', 'B') })
  })
  it('다섯 팀부터는 1위 대 3위, 2위 대 4위로 준결승을 치른다', () => {
    expect(plan('ABCDE', ladder('ABCDE'))).toMatchObject({ ready: true, size: 4, semis: [pair('A', 'C'), pair('B', 'D')], final: pair(null, null) })
  })
  it('준결승 승자가 결승에 오르고, 예전 대진의 승자는 쓰지 않는다', () => {
    const semi = (round: number, winner: string, loser: string) => played(winner, loser, { stage: 'semi', round })
    expect(plan('ABCDE', [...ladder('ABCDE'), semi(1, 'C', 'A'), semi(2, 'B', 'D')]).final).toEqual(pair('C', 'B'))
    expect(plan('ABCDE', [...ladder('ABCDE'), semi(1, 'E', 'A')]).final).toEqual(pair(null, null))
  })
  it('진출선에 걸린 동률만 대진을 막는다', () => {
    // C·D 동률: 상위 두 팀은 정해졌다
    expect(plan('ABCD', [...ladder('ABCD').filter((match) => match.winnerTeamId !== 'C')])).toMatchObject({ ready: true, seeds: ['A', 'B'] })
    // B·C 동률: 2위를 가려야 한다
    expect(plan('ABC', [played('A', 'B'), played('A', 'C')])).toMatchObject({ ready: false, blockedBy: 'tie_unresolved' })
  })
  it('아홉 팀 이상이면 운영위가 정한 진출팀을 쓴다', () => {
    const matches = ladder('ABCDEFGHI')
    expect(plan('ABCDEFGHI', matches)).toMatchObject({ ready: false, blockedBy: 'committee', size: null })
    expect(plan('ABCDEFGHI', matches, ['B', 'A', 'D', 'C'])).toMatchObject({ ready: true, size: 4, semis: [pair('B', 'D'), pair('A', 'C')] })
  })
  it('운영위가 정한 진출팀은 정규 리그가 남아 있어도 쓴다', () => {
    expect(plan('ABC', [], ['C', 'A'])).toMatchObject({ ready: true, final: pair('C', 'A') })
  })
})

describe('finalPlacing', () => {
  const semis = [played('A', 'C', { stage: 'semi', round: 1 }), played('B', 'D', { stage: 'semi', round: 2 })]
  it('결승이 끝나면 우승, 준우승, 공동 3위를 낸다', () => {
    expect(finalPlacing(semis)).toBeNull()
    expect(finalPlacing([...semis, played('B', 'A', { stage: 'final' })])).toEqual({ champion: 'B', runnerUp: 'A', third: ['C', 'D'] })
    expect(finalPlacing([played('B', 'A', { stage: 'final' })])).toEqual({ champion: 'B', runnerUp: 'A', third: [] })
  })
})

describe('matchScore', () => {
  const base = { blueTeamId: 'A', redTeamId: 'B' }
  const games = (...winners: Array<string | null>) => winners.map((winnerTeamId) => ({ winnerTeamId }))

  it('필요한 세트 수를 안다', () => {
    expect([1, 3, 5].map(setsToWin)).toEqual([1, 2, 3])
  })
  it('팀 기준으로 세트를 세고 승자를 정한다', () => {
    expect(matchScore({ ...base, bestOf: 1, games: games('B') })).toEqual({ scoreBlue: 0, scoreRed: 1, winnerTeamId: 'B' })
    expect(matchScore({ ...base, bestOf: 3, games: games('A', 'B', 'A') })).toEqual({ scoreBlue: 2, scoreRed: 1, winnerTeamId: 'A' })
  })
  it('승부가 안 났거나 세트가 넘치면 승자가 없다', () => {
    expect(matchScore({ ...base, bestOf: 3, games: games('A', null) }).winnerTeamId).toBeNull()
    expect(matchScore({ ...base, bestOf: 3, games: games('A', 'A', 'A') }).winnerTeamId).toBeNull()
  })
})

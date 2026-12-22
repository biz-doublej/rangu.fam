/**
 * 실제 Postgres 로 정산·잠금·대진을 확인한다.
 * 빈 테스트용 DB 주소를 LEAGUE_TEST_DATABASE_URL 로 줄 때만 돈다 (public 스키마를 비우고 새로 만든다).
 */
import { readFileSync } from 'node:fs'
import { eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as schema from '@/db/schema'
import type { DB } from '@/db/client'
import { leagueMatches, leaguePlayers, leaguePogAwards, leaguePointsLedger, leaguePredictionMarkets, leagueSeasons, leagueTeams, type LeagueMarket, type LeagueMatch } from '@/db/schema/league'
import { deleteGame, saveGame } from './games'
import { createMatch, finalizeMatch, reopenMatch, updateMatch } from './matches'
import { awardClosedPogs, votePog } from './pog'
import { balanceOf, claimDaily, placeBet, settleMarket } from './predictions'
import { DEFAULT_RULES } from './types'

const url = process.env.LEAGUE_TEST_DATABASE_URL
if (url) {
  const { hostname, pathname } = new URL(url)
  if (!['127.0.0.1', 'localhost'].includes(hostname) || !pathname.endsWith('_test')) throw new Error('내 컴퓨터의 *_test DB 에서만 돌릴 수 있습니다.')
}

const user = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe.skipIf(!url)('대회 DB', () => {
  let pool: Pool
  let db: DB
  let seasonId: string
  let teams: string[]

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 10 })
    db = drizzle(pool, { schema }) as DB
    await pool.query('drop schema public cascade; create schema public')
    await pool.query(readFileSync('src/db/migrations/0003_league.sql', 'utf8'))
  })
  afterAll(() => pool?.end())
  beforeEach(async () => {
    await pool.query('truncate league_seasons cascade')
    const [season] = await db.insert(leagueSeasons).values({ slug: 's', name: 's', status: 'regular', rules: DEFAULT_RULES }).returning()
    seasonId = season.id
    const rows = await db.insert(leagueTeams).values(['a', 'b', 'c'].map((slug, sortOrder) => ({ seasonId, slug, name: slug, shortName: slug, color: '#000000', colorDark: '#FFFFFF', sortOrder }))).returning()
    teams = rows.map((row) => row.id)
  })

  const addMatch = (blue: number, red: number, extra = {}) =>
    db.transaction((tx) => createMatch(tx, seasonId, { stage: 'regular', blueTeamId: teams[blue], redTeamId: teams[red], ...extra }))
  const marketOf = async (matchId: string) => (await db.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.matchId, matchId)))[0]
  const play = async (matchId: string, blue: number, winner: number, durationSec = 1800, gameNo = 1) =>
    saveGame(matchId, gameNo, { blueTeamId: teams[blue], winnerTeamId: teams[winner], durationSec }, db)
  const balance = (n: number) => balanceOf(db, seasonId, user(n))
  const playoffs = async () => Object.fromEntries((await db.select().from(leagueMatches)).filter((match) => match.stage !== 'regular').map((match) => [match.stage, [match.blueTeamId, match.redTeamId, match.status]]))

  describe('예선에서 플레이오프까지', () => {
    // [블루, 레드, 이긴 팀, 경기 시간]
    const run = async (results: number[][]) => {
      const matches: LeagueMatch[] = []
      for (const [blue, red] of results) matches.push(await addMatch(blue, red))
      for (const [index, [blue, , winner, duration]] of results.entries()) {
        await play(matches[index].id, blue, winner, duration)
        await finalizeMatch(matches[index].id, {}, db)
      }
    }
    it('6경기 결과로 순위와 대진이 정해지고 결승까지 이어진다', async () => {
      // 라운드 로빈 6경기를 먼저 만들어 두고 차례로 입력한다
      const pairs = [[0, 1, 0], [1, 2, 1], [2, 0, 0], [1, 0, 0], [2, 1, 1], [0, 2, 0]]
      const matches: LeagueMatch[] = []
      for (const [blue, red] of pairs) matches.push(await addMatch(blue, red))
      for (const [index, [blue, , winner]] of pairs.entries()) {
        expect(await playoffs()).toEqual({})
        await play(matches[index].id, blue, winner)
        await finalizeMatch(matches[index].id, {}, db)
      }
      expect(await playoffs()).toEqual({ semi: [teams[1], teams[2], 'scheduled'], final: [teams[0], null, 'scheduled'] })

      const semi = (await db.select().from(leagueMatches).where(eq(leagueMatches.stage, 'semi')))[0]
      expect(semi.bestOf).toBe(3)
      await play(semi.id, 1, 2, 1800, 1)
      await expect(finalizeMatch(semi.id, {}, db)).rejects.toThrow('2세트를 이겨야')
      await play(semi.id, 2, 2, 1800, 2) // 2세트는 진영을 바꿨다
      await finalizeMatch(semi.id, {}, db)
      expect((await playoffs()).final).toEqual([teams[0], teams[2], 'scheduled'])
    })
    it('세 팀이 모두 2승 2패면 평균 경기 시간이 짧은 순서로 가른다', async () => {
      await run([[0, 1, 0, 1500], [1, 2, 1, 2000], [2, 0, 2, 1700], [1, 0, 0, 1500], [2, 1, 1, 2000], [0, 2, 2, 1700]])
      // 평균: a (1500+1700)/2=1600, c (1700+2000)/2=1850, b (1500+2000)/2=1750
      expect(await playoffs()).toEqual({ semi: [teams[1], teams[2], 'scheduled'], final: [teams[0], null, 'scheduled'] })
    })
    it('시간까지 같으면 운영진이 순서를 정할 때까지 대진을 비워 둔다', async () => {
      await run([[0, 1, 0, 1800], [1, 2, 1, 1800], [2, 0, 2, 1800]])
      expect(await playoffs()).toEqual({})
    })
    it('예선 경기를 나중에 추가하면 채워 둔 대진을 비운다', async () => {
      await run([[0, 1, 0, 1800], [1, 2, 1, 1800], [0, 2, 0, 1800]])
      expect((await playoffs()).semi[0]).toBe(teams[1])
      await addMatch(1, 0)
      expect(await playoffs()).toEqual({ semi: [null, null, 'scheduled'], final: [null, null, 'scheduled'] })
    })
    it('예선 결과를 정정하면 대진을 비웠다가 다시 채운다', async () => {
      await run([[0, 1, 0, 1800], [1, 2, 1, 1800], [0, 2, 0, 1800]])
      const [first] = await db.select().from(leagueMatches).where(eq(leagueMatches.blueTeamId, teams[0])).limit(1)
      await reopenMatch(first.id, db)
      expect(await playoffs()).toEqual({ semi: [null, null, 'scheduled'], final: [null, null, 'scheduled'] })
      await play(first.id, 0, 0)
      await finalizeMatch(first.id, {}, db)
      expect((await playoffs()).semi.slice(0, 2)).toEqual([teams[1], teams[2]])
    })
  })

  describe('승부예측', () => {
    it('정산을 동시에 여러 번 눌러도 한 번만 지급한다', async () => {
      const match = await addMatch(0, 1)
      const market = await marketOf(match.id)
      await placeBet({ userId: user(1), marketId: market.id, optionKey: teams[0], stake: 100 }, undefined, db)
      await placeBet({ userId: user(2), marketId: market.id, optionKey: teams[1], stake: 300 }, undefined, db)
      await play(match.id, 0, 0)
      const results = await Promise.all(Array.from({ length: 6 }, () => finalizeMatch(match.id, {}, db)))
      expect(results.filter((result) => !result.alreadyDone)).toHaveLength(1)
      await finalizeMatch(match.id, {}, db)
      const again = await Promise.all(Array.from({ length: 4 }, () => db.transaction((tx) => settleMarket(tx, market.id, seasonId, teams[0]))))
      expect(again).toEqual([false, false, false, false])
      expect([await balance(1), await balance(2)]).toEqual([1300, 700])
      const [{ count }] = (await db.execute(sql`select count(*)::int as count from league_points_ledger where reason = 'payout'`)).rows as Array<{ count: number }>
      expect(count).toBe(1)
    })
    it('마감 시각은 서버 시간으로, 잠근 뒤에 본다', async () => {
      const locksAt = new Date('2027-01-10T12:00:00Z')
      const match = await addMatch(0, 1, { scheduledAt: locksAt })
      const market = await marketOf(match.id)
      const bet = (n: number, at: Date) => placeBet({ userId: user(n), marketId: market.id, optionKey: teams[0], stake: 10 }, () => at, db)
      await bet(1, new Date(locksAt.getTime() - 1))
      await expect(bet(2, locksAt)).rejects.toThrow('마감')

      // 다른 작업이 마켓을 잡고 있는 사이에 마감되면, 요청이 먼저 왔어도 받지 않는다
      let now = new Date(locksAt.getTime() - 1000)
      const holder = await pool.connect()
      await holder.query('begin')
      await holder.query('select 1 from league_prediction_markets where id = $1 for update', [market.id])
      const waiting = placeBet({ userId: user(3), marketId: market.id, optionKey: teams[0], stake: 10 }, () => now, db)
      const settled = expect(waiting).rejects.toThrow('마감')
      await new Promise((resolve) => setTimeout(resolve, 200))
      now = locksAt
      await holder.query('commit')
      holder.release()
      await settled
      expect(await balance(3)).toBe(0)
    })
    it('LIVE 로 바꾸거나 세트 결과를 넣으면 시작 시각 전이라도 잠긴다', async () => {
      const later = { scheduledAt: new Date(Date.now() + 86_400_000) }
      const live = await addMatch(0, 1, later)
      const entered = await addMatch(1, 2, later)
      const markets = [await marketOf(live.id), await marketOf(entered.id)]
      await updateMatch(live.id, { status: 'live' }, db)
      await play(entered.id, 1, 1)
      for (const market of markets) await expect(placeBet({ userId: user(1), marketId: market.id, optionKey: market.options[0].key, stake: 10 }, undefined, db)).rejects.toThrow('마감')
    })
    it('동시에 걸어도 잔액을 넘지 못하고 한 예측에 한 번만 건다', async () => {
      const markets: LeagueMarket[] = []
      for (let index = 0; index < 5; index += 1) markets.push(await marketOf((await addMatch(0, 1)).id))
      const results = await Promise.allSettled(markets.map((market) => placeBet({ userId: user(1), marketId: market.id, optionKey: teams[0], stake: 400 }, undefined, db)))
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(2)
      expect(await balance(1)).toBe(200)
      const same = await Promise.allSettled(Array.from({ length: 4 }, () => placeBet({ userId: user(2), marketId: markets[0].id, optionKey: teams[0], stake: 10 }, undefined, db)))
      expect(same.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      expect(await balance(2)).toBe(990)
    })
    it('잘못된 포인트와 선택지를 거절한다', async () => {
      const market = await marketOf((await addMatch(0, 1)).id)
      const bet = (stake: unknown, optionKey: unknown = teams[0]) => placeBet({ userId: user(1), marketId: market.id, optionKey, stake }, undefined, db)
      await expect(bet(9)).rejects.toThrow('10P부터')
      await expect(bet(-100)).rejects.toThrow('10P부터')
      await expect(bet(10.5)).rejects.toThrow('정수')
      await expect(bet('100')).rejects.toThrow('정수')
      await expect(bet(1001)).rejects.toThrow('모자랍니다')
      await expect(bet(100, teams[2])).rejects.toThrow('선택지')
      expect(await balance(1)).toBe(0)
    })
    it('결과를 정정하면 되돌리고 새 결과로 다시 정산한다', async () => {
      const match = await addMatch(0, 1)
      const market = await marketOf(match.id)
      await placeBet({ userId: user(1), marketId: market.id, optionKey: teams[0], stake: 100 }, undefined, db)
      await placeBet({ userId: user(2), marketId: market.id, optionKey: teams[1], stake: 300 }, undefined, db)
      for (const [winner, expected] of [[0, [1300, 700]], [1, [900, 1100]], [0, [1300, 700]]] as const) {
        await play(match.id, 0, winner)
        await finalizeMatch(match.id, {}, db)
        expect([await balance(1), await balance(2)]).toEqual(expected)
        await reopenMatch(match.id, db)
        expect([await balance(1), await balance(2)]).toEqual([1000, 1000])
      }
      // 정정 중에 예정으로 되돌려도 같은 예측이 하나 더 생기지 않는다
      await deleteGame(match.id, 1, db)
      await updateMatch(match.id, { status: 'scheduled' }, db)
      expect(await db.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.matchId, match.id))).toHaveLength(1)
      // 정정 중에 경기가 취소되면 더 돌려주지 않는다
      await updateMatch(match.id, { status: 'canceled' }, db)
      expect([await balance(1), await balance(2)]).toEqual([1000, 1000])
    })
    it('경기가 취소되거나 팀이 바뀌면 전원 환불한다', async () => {
      const canceled = await addMatch(0, 1)
      const changed = await addMatch(0, 1)
      for (const match of [canceled, changed]) await placeBet({ userId: user(1), marketId: (await marketOf(match.id)).id, optionKey: teams[0], stake: 100 }, undefined, db)
      expect(await balance(1)).toBe(800)
      await updateMatch(canceled.id, { status: 'canceled' }, db)
      expect(await balance(1)).toBe(900)
      await updateMatch(changed.id, { redTeamId: teams[2] }, db)
      expect(await balance(1)).toBe(1000)
      const markets = await db.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.matchId, changed.id))
      expect(markets.map((market) => market.status).sort()).toEqual(['open', 'void'])
    })
    it('출석 포인트는 하루 한 번, KST 자정에 다시 준다', async () => {
      const claim = (at: string) => claimDaily({ seasonId, userId: user(1) }, new Date(at), db)
      await Promise.all(Array.from({ length: 5 }, () => claim('2027-01-10T14:59:00Z')))
      expect(await balance(1)).toBe(1050)
      expect(await claim('2027-01-10T15:00:00Z')).toEqual({ joined: false, daily: true, balance: 1100 })
    })
  })

  it('POG 는 24시간 동안 바꿔 투표하고 마감 뒤 한 번 확정한다', async () => {
    const [p1, p2, outsider] = await db.insert(leaguePlayers).values([0, 1, 2].map((team) => ({ seasonId, teamId: teams[team], nickname: `p${team}`, role: 'MID' }))).returning()
    const match = await addMatch(0, 1)
    const vote = (n: number, playerId: string, at = new Date()) => votePog({ matchId: match.id, voterId: user(n), playerId }, at, db)
    await expect(vote(1, p1.id)).rejects.toThrow('끝난 뒤')
    await play(match.id, 0, 0)
    await finalizeMatch(match.id, {}, db)
    await expect(vote(1, outsider.id)).rejects.toThrow('선수가 아닙니다')
    await vote(1, p2.id)
    await vote(1, p1.id)
    await vote(2, p2.id)
    await awardClosedPogs(seasonId, new Date(), db)
    expect(await db.select().from(leaguePogAwards)).toEqual([])
    const closed = new Date(Date.now() + 24 * 3_600_000 + 1000)
    await expect(vote(3, p2.id, closed)).rejects.toThrow('투표가 끝났습니다')
    await Promise.all([awardClosedPogs(seasonId, closed, db), awardClosedPogs(seasonId, closed, db)])
    // 1:1 동률이라 이긴 팀 선수가 받는다
    expect(await db.select().from(leaguePogAwards)).toMatchObject([{ playerId: p1.id, votes: 1 }])
  })

  it('원장 합계가 곧 잔액이다', async () => {
    await claimDaily({ seasonId, userId: user(1) }, new Date(), db)
    const rows = await db.select().from(leaguePointsLedger)
    expect(rows.reduce((sum, row) => sum + row.delta, 0)).toBe(await balance(1))
  })
})

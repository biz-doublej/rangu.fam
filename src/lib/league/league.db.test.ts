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
import { leagueGames, leagueMatches, leaguePlayers, leaguePogAwards, leaguePointsLedger, leaguePredictionMarkets, leagueSeasons, leagueTeams, type LeagueMarket, type LeagueMatch } from '@/db/schema/league'
import { deleteGame, saveGame } from './games'
import { createResource, deleteResource, updateResource } from './admin'
import { createMatch, drawRegular, finalizeMatch, rematch, reopenMatch, updateMatch } from './matches'
import { awardClosedPogs, votePog } from './pog'
import { balanceOf, claimDaily, placeBet, settleMarket } from './predictions'
import { DEFAULT_RULES, type LeagueRules } from './types'

const url = process.env.LEAGUE_TEST_DATABASE_URL
if (url) {
  const { hostname, pathname } = new URL(url)
  if (!['127.0.0.1', 'localhost'].includes(hostname) || !pathname.endsWith('_test')) throw new Error('내 컴퓨터의 *_test DB 에서만 돌릴 수 있습니다.')
}

/** 정규 리그만 단판으로 줄여 세트 하나로 결과를 낸다 */
const RULES = { ...DEFAULT_RULES, bestOf: { ...DEFAULT_RULES.bestOf, regular: 1 } }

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
    for (const file of ['0003_league', '0004_league_cup_rules']) await pool.query(readFileSync(`src/db/migrations/${file}.sql`, 'utf8'))
  })
  afterAll(() => pool?.end())
  beforeEach(async () => {
    await pool.query('truncate league_seasons cascade')
    const [season] = await db.insert(leagueSeasons).values({ slug: 's', name: 's', status: 'regular', rules: RULES }).returning()
    seasonId = season.id
    const rows = await db.insert(leagueTeams).values(['a', 'b', 'c', 'd', 'e'].map((slug, sortOrder) => teamRow(slug, sortOrder)).slice(0, 3)).returning()
    teams = rows.map((row) => row.id)
  })

  const teamRow = (slug: string, index: number) => ({ seasonId, slug, name: slug, shortName: slug, color: `#00000${index}`, colorDark: `#FFFFF${index}`, sortOrder: index })
  const addMatch = (blue: number, red: number, extra = {}) =>
    db.transaction((tx) => createMatch(tx, seasonId, { stage: 'regular', blueTeamId: teams[blue], redTeamId: teams[red], ...extra }))
  const marketOf = async (matchId: string) => (await db.select().from(leaguePredictionMarkets).where(eq(leaguePredictionMarkets.matchId, matchId)))[0]
  const play = async (matchId: string, blue: number, winner: number, durationSec = 1800, gameNo = 1) =>
    saveGame(matchId, gameNo, { blueTeamId: teams[blue], winnerTeamId: teams[winner], durationSec }, db)
  const balance = (n: number) => balanceOf(db, seasonId, user(n))
  /** 정규 리그가 아닌 경기: [단계 순번, 블루, 레드, 상태] */
  const others = async () => (await db.select().from(leagueMatches)).filter((match) => match.stage !== 'regular' && match.status !== 'canceled')
    .map((match) => [`${match.stage}${match.round}`, teams.indexOf(match.blueTeamId!), teams.indexOf(match.redTeamId!), match.status]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  const find = async (stage: string, round = 1) => (await db.select().from(leagueMatches)).find((match) => match.stage === stage && match.round === round && match.status !== 'canceled')!
  const setRules = (rules: Partial<LeagueRules>) => updateResource('seasons', seasonId, seasonId, { rules: { ...RULES, ...rules } }, db)
  /** [블루, 레드, 이긴 팀] 경기를 모두 만든 뒤 차례로 결과를 넣는다 */
  const run = async (results: number[][]) => {
    const matches: LeagueMatch[] = []
    for (const [blue, red] of results) matches.push(await addMatch(blue, red))
    for (const [index, [blue, , winner]] of results.entries()) {
      await play(matches[index].id, blue, winner)
      await finalizeMatch(matches[index].id, {}, db)
    }
    return matches
  }
  const LADDER = [[0, 1, 0], [0, 2, 0], [1, 2, 1]]
  const addTeams = async () => {
    const rows = await db.insert(leagueTeams).values([teamRow('d', 3), teamRow('e', 4)]).returning()
    teams.push(...rows.map((row) => row.id))
    const results: number[][] = []
    for (let high = 0; high < 5; high += 1) for (let low = high + 1; low < 5; low += 1) results.push([high, low, high])
    return results
  }

  describe('정규 리그에서 결승까지', () => {
    it('추첨하면 Bo3 경기가 팀마다 두 번씩 생기고, 두 번 추첨하지 못한다', async () => {
      await db.update(leagueSeasons).set({ rules: DEFAULT_RULES }).where(eq(leagueSeasons.id, seasonId))
      const results = await Promise.allSettled([drawRegular(seasonId, db), drawRegular(seasonId, db)])
      expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected'])
      const matches = await db.select().from(leagueMatches)
      expect(matches).toHaveLength(6)
      expect(matches.every((match) => match.bestOf === 3 && match.stage === 'regular')).toBe(true)
      expect(matches.map((match) => match.round).sort()).toEqual([1, 2, 3, 4, 5, 6])
      expect(await db.select().from(leaguePredictionMarkets)).toHaveLength(6)
    })
    it('네 팀까지는 상위 두 팀이 바로 Bo5 결승을 치른다', async () => {
      await run(LADDER)
      expect(await others()).toEqual([['final1', 0, 1, 'scheduled']])
      const final = await find('final')
      expect(final.bestOf).toBe(5)
      for (const no of [1, 2]) await play(final.id, 0, 1, 1800, no)
      await expect(finalizeMatch(final.id, {}, db)).rejects.toThrow('3세트를 이겨야')
      await play(final.id, 1, 1, 1800, 3) // 세트마다 진영이 바뀔 수 있다
      expect((await finalizeMatch(final.id, {}, db)).match.winnerTeamId).toBe(teams[1])
    })
    it('다섯 팀이면 1위 대 3위, 2위 대 4위 준결승을 거친다', async () => {
      await run(await addTeams())
      expect(await others()).toEqual([['final1', -1, -1, 'scheduled'], ['semi1', 0, 2, 'scheduled'], ['semi2', 1, 3, 'scheduled']])
      await finalizeMatch((await find('semi', 1)).id, { scoreBlue: 1, scoreRed: 3 }, db)
      expect((await others())[0]).toEqual(['final1', 2, -1, 'scheduled'])
      await finalizeMatch((await find('semi', 2)).id, { scoreBlue: 3, scoreRed: 0 }, db)
      expect((await others())[0]).toEqual(['final1', 2, 1, 'scheduled'])
    })
    it('두 팀 동률이면 단판 순위 결정전을 만들고 그 결과로 진출팀을 정한다', async () => {
      await run([[0, 1, 0], [0, 2, 0], [1, 2, 1], [2, 1, 2]])
      expect(await others()).toEqual([['tiebreak1', 1, 2, 'scheduled']])
      const tiebreak = await find('tiebreak')
      expect(tiebreak.bestOf).toBe(1)
      await play(tiebreak.id, 1, 2)
      await finalizeMatch(tiebreak.id, {}, db)
      expect(await others()).toEqual([['final1', 0, 2, 'scheduled'], ['tiebreak1', 1, 2, 'done']])
      // 순위 결정전을 정정하면 결승 대진을 비웠다가 다시 채운다
      await reopenMatch(tiebreak.id, db)
      expect((await others())[0]).toEqual(['final1', -1, -1, 'scheduled'])
      await play(tiebreak.id, 1, 1)
      await finalizeMatch(tiebreak.id, {}, db)
      expect((await others())[0]).toEqual(['final1', 0, 1, 'scheduled'])
    })
    it('정규 리그 결과가 바뀌어 동률이 풀리면 순위 결정전을 취소한다', async () => {
      const matches = await run([[0, 1, 0], [0, 2, 0], [1, 0, 0], [1, 2, 1], [2, 1, 2]])
      await reopenMatch(matches[4].id, db)
      expect(await others()).toEqual([])
      await play(matches[4].id, 2, 1)
      await finalizeMatch(matches[4].id, {}, db)
      expect(await others()).toEqual([['final1', 0, 1, 'scheduled']])
    })
    it('세 팀 동률은 운영위가 순서를 정할 때까지 기다린다', async () => {
      await run([[0, 1, 0], [1, 2, 1], [2, 0, 2]])
      expect(await others()).toEqual([])
      await setRules({ manualOrder: [teams[2], teams[0], teams[1]] })
      expect(await others()).toEqual([['final1', 2, 0, 'scheduled']])
    })
    it('운영위가 진출팀을 정하면 정규 리그가 남아 있어도 그대로 따른다', async () => {
      await addMatch(0, 1)
      await setRules({ finalists: [teams[2], teams[1]] })
      expect(await others()).toEqual([['final1', 2, 1, 'scheduled']])
      await addMatch(0, 2)
      expect(await others()).toEqual([['final1', 2, 1, 'scheduled']])
      await expect(setRules({ finalists: [teams[2], user(9)] })).rejects.toThrow('이 시즌의 팀이 아닙니다')
    })
    it('정규 리그 경기를 나중에 추가하면 결승 대진을 비운다', async () => {
      await run(LADDER)
      await addMatch(1, 0)
      expect(await others()).toEqual([['final1', -1, -1, 'scheduled']])
    })
  })

  describe('몰수·중단·재경기·해체', () => {
    it('몰수패는 상대 승리로 기록하고 예측은 모두 돌려준다', async () => {
      const match = await addMatch(0, 1, { bestOf: 3 })
      const market = await marketOf(match.id)
      await placeBet({ userId: user(1), marketId: market.id, optionKey: teams[0], stake: 100 }, undefined, db)
      await placeBet({ userId: user(2), marketId: market.id, optionKey: teams[1], stake: 300 }, undefined, db)
      await play(match.id, 0, 0)
      await expect(finalizeMatch(match.id, { forfeitTeamId: teams[2] }, db)).rejects.toThrow('이 경기의 팀이 아닙니다')
      const { match: done } = await finalizeMatch(match.id, { forfeitTeamId: teams[0], note: ' 10분 초과 지각 ' }, db)
      expect(done).toMatchObject({ status: 'done', winnerTeamId: teams[1], scoreBlue: 1, scoreRed: 2, outcome: 'forfeit', outcomeNote: '10분 초과 지각' })
      expect([await balance(1), await balance(2)]).toEqual([1000, 1000])
      const [p1] = await db.insert(leaguePlayers).values({ seasonId, teamId: teams[1], nickname: 'p', role: 'MID' }).returning()
      await expect(votePog({ matchId: match.id, voterId: user(1), playerId: p1.id }, new Date(), db)).rejects.toThrow('몰수')
      // 정정하면 몰수 표시가 사라지고, 다시 확정해도 포인트는 그대로다
      expect(await reopenMatch(match.id, db)).toMatchObject({ status: 'live', outcome: null, outcomeNote: null })
      await play(match.id, 1, 0, 1800, 2)
      await finalizeMatch(match.id, {}, db)
      expect([await balance(1), await balance(2)]).toEqual([1000, 1000])
    })
    it('진행 중인 경기만 중단하고, 끝나면 중단이 풀린다', async () => {
      const match = await addMatch(0, 1)
      await expect(updateMatch(match.id, { isPaused: true }, db)).rejects.toThrow('진행 중인 경기만')
      await updateMatch(match.id, { status: 'live' }, db)
      expect((await updateMatch(match.id, { isPaused: true }, db)).isPaused).toBe(true)
      await play(match.id, 0, 0)
      expect((await finalizeMatch(match.id, {}, db)).match.isPaused).toBe(false)
    })
    it('재경기는 세트 기록을 지우고 예측을 그대로 둔다', async () => {
      const match = await addMatch(0, 1, { bestOf: 3 })
      const market = await marketOf(match.id)
      await placeBet({ userId: user(1), marketId: market.id, optionKey: teams[0], stake: 100 }, undefined, db)
      await expect(rematch(match.id, db)).rejects.toThrow('진행 중인 경기만')
      await play(match.id, 0, 0)
      expect(await rematch(match.id, db)).toMatchObject({ status: 'scheduled', scoreBlue: 0, scoreRed: 0 })
      expect(await db.select().from(leagueGames)).toEqual([])
      expect(await balance(1)).toBe(900)
      expect((await marketOf(match.id)).status).toBe('open')
    })
    it('결승 전에 해체하면 상대가 경기 없이 우승한다', async () => {
      await run(LADDER)
      const final = await find('final')
      await placeBet({ userId: user(1), marketId: (await marketOf(final.id)).id, optionKey: teams[0], stake: 100 }, undefined, db)
      await updateResource('teams', teams[0], seasonId, { disbanded: true }, db)
      expect(await find('final')).toMatchObject({ status: 'done', outcome: 'walkover', winnerTeamId: teams[1], scoreBlue: 0, scoreRed: 0 })
      expect(await balance(1)).toBe(1000)
    })
    it('준결승 전에 해체하면 상대가 결승에 오르고 다른 팀을 올리지 않는다', async () => {
      await run(await addTeams())
      await updateResource('teams', teams[0], seasonId, { disbanded: true }, db)
      expect(await others()).toEqual([['final1', 2, -1, 'scheduled'], ['semi1', 0, 2, 'done'], ['semi2', 1, 3, 'scheduled']])
      // 준결승을 이긴 팀이 결승 전에 해체해도 같다
      await finalizeMatch((await find('semi', 2)).id, { scoreBlue: 3, scoreRed: 0 }, db)
      await updateResource('teams', teams[1], seasonId, { disbanded: true }, db)
      expect(await find('final')).toMatchObject({ status: 'done', outcome: 'walkover', winnerTeamId: teams[2] })
    })
    it('정규 리그 중에 해체해도 치른 결과는 남고 남은 경기는 그대로 둔다', async () => {
      await run([[0, 1, 0]])
      const left = await addMatch(0, 2)
      await updateResource('teams', teams[0], seasonId, { disbanded: true }, db)
      const rows = await db.select().from(leagueMatches)
      expect(rows.find((match) => match.id === left.id)?.status).toBe('scheduled')
      expect(rows.filter((match) => match.status === 'done')).toHaveLength(1)
    })
  })

  describe('명단', () => {
    const player = (nickname: string, extra = {}) => createResource('players', seasonId, { teamId: teams[0], nickname, role: 'MID', ...extra }, db) as Promise<typeof leaguePlayers.$inferSelect>
    const lock = () => db.update(leagueSeasons).set({ startsAt: new Date(Date.now() + 86_400_000) }).where(eq(leagueSeasons.id, seasonId))
    const read = async (id: string) => (await db.select().from(leaguePlayers).where(eq(leaguePlayers.id, id)))[0]

    it('동시에 등록해도 정원을 넘지 않는다', async () => {
      const results = await Promise.allSettled(Array.from({ length: 7 }, (_, index) => player(`p${index}`)))
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(5)
    })
    it('같은 사람은 한 팀에만 등록한다', async () => {
      await player('페이커')
      await expect(player('페이커', { teamId: teams[1] })).rejects.toThrow('이미 등록된 사람')
    })
    it('새 주장을 정하면 앞 주장이 내려오고, 주장의 다른 정보를 고쳐도 주장은 그대로다', async () => {
      const first = await player('p1', { isCaptain: true })
      const second = await player('p2', { isCaptain: true })
      expect([(await read(first.id)).isCaptain, (await read(second.id)).isCaptain]).toEqual([false, true])
      await updateResource('players', second.id, seasonId, { nickname: 'p3' }, db)
      expect((await read(second.id)).isCaptain).toBe(true)
    })
    it('명단 확정 뒤에는 승인 사유가 있어야 바꾼다', async () => {
      const first = await player('p1')
      await lock()
      await expect(player('p2')).rejects.toThrow('승인 사유')
      await expect(updateResource('players', first.id, seasonId, { nickname: 'x' }, db)).rejects.toThrow('승인 사유')
      await expect(deleteResource('players', first.id, db)).rejects.toThrow('지울 수 없습니다')
      await expect(updateResource('teams', teams[0], seasonId, { name: 'x' }, db)).rejects.toThrow('승인 사유')
      // 명단이 바뀌지 않는 수정과 주장 교체는 된다
      await updateResource('teams', teams[0], seasonId, { name: 'a', motto: '가자' }, db)
      await updateResource('players', first.id, seasonId, { nickname: 'p1', role: 'TOP', isCaptain: true }, db)
      await player('p2', { approvalNote: '부상' })
      await updateResource('players', first.id, seasonId, { isCaptain: false, isActive: false, approvalNote: '가족 사정' }, db)
      expect(await read(first.id)).toMatchObject({ isActive: false, approvalNote: '가족 사정' })
      // 예전 승인 사유가 다음 변경까지 허락하지는 않는다
      await expect(updateResource('players', first.id, seasonId, { isActive: true, approvalNote: null }, db)).rejects.toThrow('승인 사유')
    })
    it('팀 이름과 컬러는 겹칠 수 없다', async () => {
      const team = { slug: 'z', name: 'z', shortName: 'z', color: '#123456', colorDark: '#654321' }
      await expect(createResource('teams', seasonId, { ...team, color: '#000001' }, db)).rejects.toThrow('완전히 같습니다')
      await expect(createResource('teams', seasonId, { ...team, name: 'a' }, db)).rejects.toThrow('팀 이름')
      await createResource('teams', seasonId, team, db)
    })
    it('감독은 경기 기록에 넣을 수 없다', async () => {
      const head = await player('감독', { role: 'HEAD' })
      const match = await addMatch(0, 1)
      await expect(saveGame(match.id, 1, { blueTeamId: teams[0], winnerTeamId: teams[0], stats: [{ playerId: head.id, championKey: 'Ahri' }] }, db)).rejects.toThrow('감독과 코치')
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

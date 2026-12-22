/**
 * 대회(/league) 자리표시자 데이터: 3팀 × 6명, 추첨한 정규 리그 6경기. 순위 결정전과 파이널 라운드는 결과에 따라 자동으로 생긴다.
 *
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:5432/dev npx tsx scripts/seed-league.ts
 *
 * 로컬 DB 에만 쓴다. localhost 라도 Cloud SQL Proxy 로 운영에 연결돼 있을 수 있으므로
 * 접속한 DB 에 위키 문서가 이미 많으면(운영으로 보이면) 멈춘다. 같은 slug 의 시즌이 있으면 아무것도 하지 않는다.
 */
import { randomInt } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { getDb } from '../src/db/client'
import { leaguePlayers, leagueSeasons, leagueTeams } from '../src/db/schema/league'
import { createMatch } from '../src/lib/league/matches'
import { drawSchedule } from '../src/lib/league/schedule'
import { DEFAULT_RULES, type PlayerRole } from '../src/lib/league/types'

const SLUG = '2027-cup'
const TEAMS = [
  { slug: 'team-a', name: '팀A', shortName: 'A', color: '#3B82F6', colorDark: '#60A5FA', motto: '출사표를 적어 주세요.' },
  { slug: 'team-b', name: '팀B', shortName: 'B', color: '#EF4444', colorDark: '#F87171', motto: '출사표를 적어 주세요.' },
  { slug: 'team-c', name: '팀C', shortName: 'C', color: '#10B981', colorDark: '#34D399', motto: '출사표를 적어 주세요.' },
]
const ROLES: PlayerRole[] = ['TOP', 'JGL', 'MID', 'ADC', 'SUP', 'SUB']

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL 이 필요합니다.')
  const { hostname } = new URL(url)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) throw new Error('로컬 DB 에만 시드를 넣을 수 있습니다.')

  const db = getDb()
  const pages = await db.execute(sql`select count(*)::int as count from wiki_pages`)
  if (Number(pages.rows[0].count) > 50) throw new Error('위키 문서가 많은 DB 입니다. 운영 DB 로 보여 멈춥니다.')

  const [existing] = await db.select().from(leagueSeasons).where(eq(leagueSeasons.slug, SLUG)).limit(1)
  if (existing) return console.warn(`이미 있는 시즌입니다: ${SLUG}`)

  await db.transaction(async (tx) => {
    const firstMatch = new Date()
    firstMatch.setUTCDate(firstMatch.getUTCDate() + 7)
    firstMatch.setUTCHours(11, 0, 0, 0) // 20:00 KST
    const day = (offset: number) => new Date(firstMatch.getTime() + offset * 24 * 60 * 60 * 1000)

    const [season] = await tx.insert(leagueSeasons)
      .values({ slug: SLUG, name: '작업공작소 리그컵', status: 'regular', rules: DEFAULT_RULES, startsAt: day(0), endsAt: day(28) }).returning()
    const teams = await tx.insert(leagueTeams).values(TEAMS.map((team, sortOrder) => ({ ...team, seasonId: season.id, sortOrder }))).returning()
    await tx.insert(leaguePlayers).values(teams.flatMap((team) => ROLES.map((role, index) => ({
      seasonId: season.id, teamId: team.id, nickname: `${team.shortName}선수${index + 1}`, role, isCaptain: index === 2, isMember: index === 0,
    }))))
    // createMatch 가 단계별 경기 방식을 정하고 승리 팀 예측도 함께 연다
    for (const [index, pair] of drawSchedule(teams.map((team) => team.id), (max) => randomInt(max)).entries()) {
      await createMatch(tx, season.id, { stage: 'regular', round: index + 1, ...pair, scheduledAt: day(Math.floor(index / 3) * 7 + (index % 3)) })
    }
  })
  console.warn(`시드 완료: ${SLUG}`)
}

main().then(() => process.exit(0), (error) => {
  console.error(error)
  process.exit(1)
})

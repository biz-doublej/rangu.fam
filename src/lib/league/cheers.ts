import { and, eq, gt, sql } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { leagueCheers, leagueTeams } from '@/db/schema/league'
import { LeagueError } from './http'
import { isUuid } from './validate'

export const CHEER_MAX = 80
export const CHEERS_PER_MINUTE = 3

/**
 * 도발은 되지만 욕설은 안 된다. 기호를 끼워 넣은 표현도 잡되 띄어쓰기는 남긴다
 * ("다시 발로", "어느 금요일" 같은 평범한 문장이 걸리지 않게).
 */
const BANNED = ['시발', '씨발', '씨빨', '시빨', 'ㅅㅂ', 'ㅆㅂ', '병신', '븅신', 'ㅂㅅ', '개새끼', '개색기', '좆', '존나', '지랄', '느금마', '니애미', '엠창', '창녀', '한남충', '김치녀', 'fuck', 'shit', 'bitch', 'nigg']

export function checkCheer(input: unknown): string {
  if (typeof input !== 'string') throw new LeagueError('응원을 입력해 주세요.')
  const body = input.replace(/\s+/g, ' ').trim()
  if (!body) throw new LeagueError('응원을 입력해 주세요.')
  if (Array.from(body).length > CHEER_MAX) throw new LeagueError(`응원은 ${CHEER_MAX}자까지 쓸 수 있습니다.`)
  const flat = body.toLowerCase().replace(/[^0-9a-zㄱ-ㅎㅏ-ㅣ가-힣 ]/g, '')
  if (BANNED.some((word) => flat.includes(word))) throw new LeagueError('쓸 수 없는 표현이 있습니다.')
  return body
}

export async function postCheer(input: { seasonId: string; userId: string; teamId: unknown; body: unknown }, db = getDb()) {
  const body = checkCheer(input.body)
  const { teamId } = input
  if (!isUuid(teamId)) throw new LeagueError('응원할 팀을 골라 주세요.')
  return db.transaction(async (tx) => {
    // 같은 사람의 동시 요청이 분당 제한을 넘지 않게 한 줄로 세운다
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`league-cheer:${input.userId}`}, 0))`)
    const [team] = await tx.select({ id: leagueTeams.id }).from(leagueTeams).where(and(eq(leagueTeams.id, teamId), eq(leagueTeams.seasonId, input.seasonId))).limit(1)
    if (!team) throw new LeagueError('응원할 팀을 골라 주세요.')
    const [recent] = await tx.select({ count: sql<number>`count(*)::int` }).from(leagueCheers)
      .where(and(eq(leagueCheers.userId, input.userId), gt(leagueCheers.createdAt, sql`now() - interval '1 minute'`)))
    if (recent.count >= CHEERS_PER_MINUTE) throw new LeagueError(`응원은 1분에 ${CHEERS_PER_MINUTE}개까지 남길 수 있습니다.`, 429)
    const [cheer] = await tx.insert(leagueCheers).values({ seasonId: input.seasonId, userId: input.userId, teamId, body }).returning()
    return cheer
  })
}

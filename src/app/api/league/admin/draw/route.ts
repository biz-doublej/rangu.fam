import { assertUuid } from '@/lib/league/admin'
import { requireLeagueAdmin } from '@/lib/league/auth'
import { leagueRoute, readBody } from '@/lib/league/http'
import { drawRegular } from '@/lib/league/matches'

export const dynamic = 'force-dynamic'

/** 정규 리그 대진 추첨. 팀마다 다른 모든 팀과 두 번씩 붙는 경기를 만든다. */
export const POST = leagueRoute(async (request) => {
  const body = await readBody(request)
  const seasonId = assertUuid(typeof body.seasonId === 'string' ? body.seasonId : '')
  await requireLeagueAdmin(request, seasonId)
  return { created: await drawRegular(seasonId) }
})

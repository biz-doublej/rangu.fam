import { assertUuid } from '@/lib/league/admin'
import { requireLeagueAdmin } from '@/lib/league/auth'
import { leagueRoute, readBody } from '@/lib/league/http'
import { refreshTiers } from '@/lib/league/riot'

export const dynamic = 'force-dynamic'

/** 하루가 지난 선수 티어를 Riot 에서 다시 읽는다. */
export const POST = leagueRoute(async (request) => {
  const { seasonId } = await readBody(request)
  const id = assertUuid(String(seasonId))
  await requireLeagueAdmin(request, id)
  return refreshTiers(id)
})

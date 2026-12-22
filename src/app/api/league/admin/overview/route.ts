import { assertUuid, readOverview } from '@/lib/league/admin'
import { requireLeagueAdmin } from '@/lib/league/auth'
import { LeagueError, leagueRoute } from '@/lib/league/http'

export const dynamic = 'force-dynamic'

export const GET = leagueRoute(async (request) => {
  const seasonId = assertUuid(request.nextUrl.searchParams.get('seasonId') ?? '')
  await requireLeagueAdmin(request, seasonId)
  const overview = await readOverview(seasonId)
  if (!overview.bundle) throw new LeagueError('시즌을 찾을 수 없습니다.', 404)
  return overview
})

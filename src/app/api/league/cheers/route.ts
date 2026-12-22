import { requireUser } from '@/lib/league/auth'
import { postCheer } from '@/lib/league/cheers'
import { LeagueError, leagueRoute, readBody } from '@/lib/league/http'
import { loadCheers, readCurrentSeasonId } from '@/lib/league/queries'

export const dynamic = 'force-dynamic'

export const GET = leagueRoute(async () => {
  const seasonId = await readCurrentSeasonId()
  return { cheers: seasonId ? await loadCheers(seasonId, 100) : [] }
})

export const POST = leagueRoute(async (request) => {
  const user = await requireUser(request)
  const seasonId = await readCurrentSeasonId()
  if (!seasonId) throw new LeagueError('진행 중인 대회가 없습니다.', 404)
  const body = await readBody(request)
  const cheer = await postCheer({ seasonId, userId: user.id, teamId: body.teamId, body: body.body })
  return { id: cheer.id }
})

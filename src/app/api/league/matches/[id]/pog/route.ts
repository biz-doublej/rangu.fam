import { assertUuid } from '@/lib/league/admin'
import { requireUser } from '@/lib/league/auth'
import { leagueRoute, readBody } from '@/lib/league/http'
import { votePog } from '@/lib/league/pog'

export const dynamic = 'force-dynamic'

export const POST = leagueRoute(async (request, { id }) => {
  const user = await requireUser(request)
  const { playerId } = await readBody(request)
  await votePog({ matchId: assertUuid(id), voterId: user.id, playerId })
  return {}
})

import { requireMatchAdmin } from '@/lib/league/adminMatch'
import { leagueRoute } from '@/lib/league/http'
import { reopenMatch } from '@/lib/league/matches'

export const dynamic = 'force-dynamic'

/** 결과 정정. 정산을 되돌리고 경기를 다시 연다. */
export const POST = leagueRoute(async (request, { id }) => {
  await requireMatchAdmin(request, id)
  await reopenMatch(id)
  return {}
})

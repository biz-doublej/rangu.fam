import { requireMatchAdmin } from '@/lib/league/adminMatch'
import { leagueRoute } from '@/lib/league/http'
import { rematch } from '@/lib/league/matches'

export const dynamic = 'force-dynamic'

/** 재경기. 세트 기록을 지우고 경기를 예정으로 되돌린다. */
export const POST = leagueRoute(async (request, { id }) => {
  await requireMatchAdmin(request, id)
  await rematch(id)
  return {}
})

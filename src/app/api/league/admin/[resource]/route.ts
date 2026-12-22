import { addLeagueAdmin, assertUuid, createResource } from '@/lib/league/admin'
import { requireLeagueAdmin, requireSiteAdmin } from '@/lib/league/auth'
import { LeagueError, leagueRoute, readBody } from '@/lib/league/http'
import { isEditable, parseResource } from '@/lib/league/validate'

export const dynamic = 'force-dynamic'

/** 시즌·팀·선수·경기·클립 만들기. 시즌과 운영진 지정은 위키 관리자만 한다. */
export const POST = leagueRoute(async (request, { resource }) => {
  const body = await readBody(request)
  const seasonId = typeof body.seasonId === 'string' ? assertUuid(body.seasonId) : null
  if (resource === 'admins') {
    await requireSiteAdmin(request)
    if (!seasonId) throw new LeagueError('시즌을 골라 주세요.')
    await addLeagueAdmin(seasonId, body.username)
    return {}
  }
  if (!isEditable(resource)) throw new LeagueError('없는 항목입니다.', 404)
  if (resource === 'seasons') await requireSiteAdmin(request)
  else await requireLeagueAdmin(request, seasonId)
  return { item: await createResource(resource, seasonId, parseResource(resource, body, false)) }
})

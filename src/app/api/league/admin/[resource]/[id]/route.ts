import type { NextRequest } from 'next/server'
import { assertUuid, deleteResource, removeLeagueAdmin, seasonOf, setCheerHidden, updateResource } from '@/lib/league/admin'
import { requireLeagueAdmin, requireSiteAdmin } from '@/lib/league/auth'
import { LeagueError, leagueRoute, readBody } from '@/lib/league/http'
import { isEditable, parseResource } from '@/lib/league/validate'

export const dynamic = 'force-dynamic'

/** 로그인부터 확인한다. 로그인 없이 항목이 있는지 알아낼 수 없게 한다. */
async function authorize(request: NextRequest, resource: string, id: string) {
  await requireLeagueAdmin(request, resource === 'cheers' || isEditable(resource) ? await seasonOf(resource, id).catch((error) => {
    if (error instanceof LeagueError) return null
    throw error
  }) : null)
  if (resource !== 'cheers' && !isEditable(resource)) throw new LeagueError('없는 항목입니다.', 404)
  return seasonOf(resource, id)
}

export const PATCH = leagueRoute(async (request, { resource, id }) => {
  const seasonId = await authorize(request, resource, id)
  const body = await readBody(request)
  if (resource === 'cheers') {
    if (typeof body.isHidden !== 'boolean') throw new LeagueError('숨김 여부를 보내 주세요.')
    await setCheerHidden(id, body.isHidden)
    return {}
  }
  if (!isEditable(resource)) throw new LeagueError('없는 항목입니다.', 404)
  return { item: await updateResource(resource, id, seasonId, parseResource(resource, body, true)) }
})

export const DELETE = leagueRoute(async (request, { resource, id }) => {
  if (resource === 'admins') {
    await requireSiteAdmin(request)
    await removeLeagueAdmin(assertUuid(request.nextUrl.searchParams.get('seasonId') ?? ''), id)
    return {}
  }
  await authorize(request, resource, id)
  if (resource === 'cheers' || !isEditable(resource)) throw new LeagueError('지울 수 없는 항목입니다.')
  if (resource === 'seasons') await requireSiteAdmin(request)
  await deleteResource(resource, id)
  return {}
})

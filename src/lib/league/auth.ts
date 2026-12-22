import type { NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { and, eq } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { leagueAdmins } from '@/db/schema/league'
import { getAuthenticatedWikiUser, type IWikiUser } from '@/lib/doublejAuth'
import { LeagueError, isMissingTable } from './http'

type Role = Pick<IWikiUser, 'id' | 'role'>

/** 위키 관리자. 시즌 만들기와 대회 운영진 지정은 이 사람만 할 수 있다. */
export function isSiteAdmin(user: Pick<IWikiUser, 'role'>): boolean {
  return user.role === 'admin' || user.role === 'owner'
}

/** 대회 운영진: 위키 관리자이거나 시즌별 운영진 목록에 있는 사람 */
export async function isLeagueAdmin(user: Role, seasonId: string | null): Promise<boolean> {
  if (isSiteAdmin(user)) return true
  if (!seasonId) return false
  const [row] = await getDb()
    .select({ id: leagueAdmins.wikiUserId })
    .from(leagueAdmins)
    .where(and(eq(leagueAdmins.seasonId, seasonId), eq(leagueAdmins.wikiUserId, user.id)))
    .limit(1)
  return Boolean(row)
}

export async function requireUser(request: NextRequest): Promise<IWikiUser> {
  const user = await getAuthenticatedWikiUser(request)
  if (!user) throw new LeagueError('로그인이 필요합니다.', 401)
  return user
}

export async function requireLeagueAdmin(request: NextRequest, seasonId: string | null): Promise<IWikiUser> {
  const user = await requireUser(request)
  if (!(await isLeagueAdmin(user, seasonId))) throw new LeagueError('대회 운영진만 할 수 있습니다.', 403)
  return user
}

export async function requireSiteAdmin(request: NextRequest): Promise<IWikiUser> {
  const user = await requireUser(request)
  if (!isSiteAdmin(user)) throw new LeagueError('위키 관리자만 할 수 있습니다.', 403)
  return user
}

export interface LeagueViewer {
  id: string
  name: string
  isAdmin: boolean
  isSiteAdmin: boolean
}

/** 서버 컴포넌트에서 지금 로그인한 사람을 읽는다. */
export async function getLeagueViewer(seasonId: string | null): Promise<LeagueViewer | null> {
  // getAuthenticatedWikiUser 는 요청에서 쿠키만 읽는다
  const user = await getAuthenticatedWikiUser({ cookies: cookies() } as unknown as NextRequest)
  if (!user) return null
  const isAdmin = await isLeagueAdmin(user, seasonId).catch((error) => {
    if (isMissingTable(error)) return false
    throw error
  })
  return { id: user.id, name: user.displayName || user.username, isAdmin, isSiteAdmin: isSiteAdmin(user) }
}

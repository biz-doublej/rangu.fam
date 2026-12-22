import type { NextRequest } from 'next/server'
import { seasonOf } from './admin'
import { requireLeagueAdmin, requireUser } from './auth'

/** 경기가 속한 시즌의 운영진인지 확인한다. 로그인 여부를 먼저 본다. */
export async function requireMatchAdmin(request: NextRequest, matchId: string) {
  await requireUser(request)
  await requireLeagueAdmin(request, await seasonOf('matches', matchId))
}

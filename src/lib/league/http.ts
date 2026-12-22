import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'

export const LEAGUE_TAG = 'league'

/** 사용자에게 그대로 보여줄 수 있는 오류 */
export class LeagueError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message)
  }
}

/** Drizzle 이 감싼 오류까지 뒤져 Postgres 오류 코드를 찾는다. */
export function pgErrorCode(error: unknown): string | null {
  let current: any = error
  for (let depth = 0; current && depth < 5; depth += 1) {
    if (typeof current.code === 'string' && /^[0-9A-Z]{5}$/.test(current.code)) return current.code
    current = current.cause
  }
  return null
}

export const isMissingTable = (error: unknown) => pgErrorCode(error) === '42P01'

const PG_MESSAGES: Record<string, [string, number]> = {
  '42P01': ['대회 기능이 아직 준비되지 않았습니다. (테이블 없음)', 503],
  '23505': ['이미 있는 항목입니다.', 409],
  '23503': ['연결된 기록이 있어 처리할 수 없습니다.', 409],
  '23001': ['연결된 기록이 있어 처리할 수 없습니다.', 409],
  '22P02': ['잘못된 식별자입니다.', 400],
}

type Context = { params: Record<string, string> }

/** 오류 처리와 캐시 무효화를 한곳에서 한다. 쓰기 요청이 성공하면 대회 화면 캐시를 비운다. */
export function leagueRoute(handler: (request: NextRequest, params: Record<string, string>) => Promise<unknown>) {
  return async (request: NextRequest, context: Context) => {
    try {
      const data = await handler(request, context?.params ?? {})
      if (request.method !== 'GET') revalidateTag(LEAGUE_TAG)
      return NextResponse.json({ success: true, ...(data as object) })
    } catch (error) {
      if (error instanceof LeagueError) {
        return NextResponse.json({ success: false, error: error.message }, { status: error.status })
      }
      const known = PG_MESSAGES[pgErrorCode(error) ?? '']
      if (known) return NextResponse.json({ success: false, error: known[0] }, { status: known[1] })
      console.error('대회 API 오류:', error)
      return NextResponse.json({ success: false, error: '처리 중 오류가 발생했습니다.' }, { status: 500 })
    }
  }
}

export async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new LeagueError('요청 내용을 읽을 수 없습니다.')
  return body as Record<string, unknown>
}

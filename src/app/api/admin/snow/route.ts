import { NextRequest, NextResponse } from 'next/server'
import { SNOW_MODES, type SnowMode } from '@/lib/wiki/season'
import { isMissingTable, readSnowMode, writeSnowMode } from '@/lib/wiki/snowSetting'
import { getStaffUser } from '@/lib/staffAuth'

export const dynamic = 'force-dynamic'

const FORBIDDEN = { success: false, error: '관리자 권한이 필요합니다.' }
const NO_TABLE = { success: false, error: '운영 설정 표가 없습니다. 서버와 DB 탭에서 "관리자 도구 표"를 먼저 실행해 주세요.' }

export async function GET(request: NextRequest) {
  if (!(await getStaffUser(request))?.isAdmin) return NextResponse.json(FORBIDDEN, { status: 403 })
  return NextResponse.json({ success: true, ...(await readSnowMode()) })
}

/** PUT { mode: 'auto' | 'on' | 'off' } */
export async function PUT(request: NextRequest) {
  const staff = await getStaffUser(request)
  if (!staff?.isAdmin) return NextResponse.json(FORBIDDEN, { status: 403 })

  const mode = (await request.json().catch(() => null))?.mode
  if (!SNOW_MODES.includes(mode)) {
    return NextResponse.json({ success: false, error: '설정 값이 올바르지 않습니다.' }, { status: 400 })
  }

  try {
    await writeSnowMode(mode as SnowMode, staff.user.username)
  } catch (error) {
    if (isMissingTable(error)) return NextResponse.json(NO_TABLE, { status: 503 })
    throw error
  }
  return NextResponse.json({ success: true, mode, tableReady: true })
}

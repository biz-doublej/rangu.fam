import { NextResponse } from 'next/server'
import { readSnowMode } from '@/lib/wiki/snowSetting'

export const dynamic = 'force-dynamic'

/** 운영진이 고른 눈 설정(auto · on · off). 기간 판정은 화면에서 한다. 읽지 못하면 auto. */
export async function GET() {
  try {
    const { mode } = await readSnowMode()
    return NextResponse.json({ success: true, mode })
  } catch (error) {
    console.error('눈 설정 조회 오류:', error)
    return NextResponse.json({ success: true, mode: 'auto' })
  }
}

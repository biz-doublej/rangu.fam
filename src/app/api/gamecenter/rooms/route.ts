import { NextRequest, NextResponse } from 'next/server'
import { gamecenterErrorResponse, requireGamecenterUser } from '@/lib/gamecenter/auth'
import { fetchOpenRooms } from '@/lib/gamecenter/rt'

export const dynamic = 'force-dynamic'

/** GET /api/gamecenter/rooms — 로비의 열린 방 목록 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireGamecenterUser(request)
    if (!auth.ok) return auth.response
    return NextResponse.json({ success: true, rooms: await fetchOpenRooms(auth.user.id) })
  } catch (error) {
    return gamecenterErrorResponse(error, '열린 방 목록')
  }
}

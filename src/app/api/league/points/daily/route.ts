import { requireUser } from '@/lib/league/auth'
import { LeagueError, leagueRoute } from '@/lib/league/http'
import { claimDaily } from '@/lib/league/predictions'
import { readCurrentSeasonId } from '@/lib/league/queries'

export const dynamic = 'force-dynamic'

/** 첫 참여 포인트와 오늘 출석 포인트를 받는다. 하루에 여러 번 불러도 한 번만 준다. */
export const POST = leagueRoute(async (request) => {
  const user = await requireUser(request)
  const seasonId = await readCurrentSeasonId()
  if (!seasonId) throw new LeagueError('진행 중인 대회가 없습니다.', 404)
  return claimDaily({ seasonId, userId: user.id })
})

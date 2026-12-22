import { requireMatchAdmin } from '@/lib/league/adminMatch'
import { leagueRoute, readBody } from '@/lib/league/http'
import { finalizeMatch } from '@/lib/league/matches'
import { intIn } from '@/lib/league/validate'

export const dynamic = 'force-dynamic'

/** 결과 확정. 예측 정산과 플레이오프 대진까지 한 번에 처리한다. */
export const POST = leagueRoute(async (request, { id }) => {
  await requireMatchAdmin(request, id)
  const body = await readBody(request)
  const score = (value: unknown, label: string) => (value === undefined || value === null ? undefined : intIn(0, 3)(value, label))
  const { alreadyDone } = await finalizeMatch(id, { scoreBlue: score(body.scoreBlue, '블루 팀 스코어'), scoreRed: score(body.scoreRed, '레드 팀 스코어') })
  return { alreadyDone }
})

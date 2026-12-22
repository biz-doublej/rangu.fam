import { requireMatchAdmin } from '@/lib/league/adminMatch'
import { LeagueError, leagueRoute, readBody } from '@/lib/league/http'
import { finalizeMatch } from '@/lib/league/matches'
import { intIn, isUuid } from '@/lib/league/validate'

export const dynamic = 'force-dynamic'

/** 결과 확정(몰수패 포함). 예측 정산과 다음 대진까지 한 번에 처리한다. */
export const POST = leagueRoute(async (request, { id }) => {
  await requireMatchAdmin(request, id)
  const body = await readBody(request)
  const score = (value: unknown, label: string) => (value === undefined || value === null ? undefined : intIn(0, 3)(value, label))
  const { forfeitTeamId, note } = body
  if (forfeitTeamId !== undefined && !isUuid(forfeitTeamId)) throw new LeagueError('몰수패한 팀을 골라 주세요.')
  if (note !== undefined && (typeof note !== 'string' || note.length > 100)) throw new LeagueError('몰수 사유는 100자까지 적을 수 있습니다.')
  const { alreadyDone } = await finalizeMatch(id, {
    scoreBlue: score(body.scoreBlue, '블루 팀 스코어'), scoreRed: score(body.scoreRed, '레드 팀 스코어'), forfeitTeamId, note,
  })
  return { alreadyDone }
})

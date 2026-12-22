import { assertUuid } from '@/lib/league/admin'
import { requireMatchAdmin } from '@/lib/league/adminMatch'
import { LeagueError, leagueRoute, readBody } from '@/lib/league/http'
import { controlMarket } from '@/lib/league/matches'
import { MARKET_KINDS, type MarketKind } from '@/lib/league/types'

export const dynamic = 'force-dynamic'

/** { action: 'open', kind } | { action: 'settle', marketId, resultKey } | { action: 'void', marketId } */
export const POST = leagueRoute(async (request, { id }) => {
  await requireMatchAdmin(request, id)
  const { action, kind, marketId, resultKey } = await readBody(request)
  if (action === 'open') {
    if (!MARKET_KINDS.includes(kind as MarketKind)) throw new LeagueError('예측 종류를 골라 주세요.')
    await controlMarket(id, { type: 'open', kind: kind as MarketKind })
  } else if (action === 'settle') {
    await controlMarket(id, { type: 'settle', marketId: assertUuid(String(marketId)), resultKey: String(resultKey) })
  } else if (action === 'void') {
    await controlMarket(id, { type: 'void', marketId: assertUuid(String(marketId)) })
  } else throw new LeagueError('할 수 없는 작업입니다.')
  return {}
})

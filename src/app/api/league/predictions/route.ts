import { getAuthenticatedWikiUser } from '@/lib/doublejAuth'
import { requireUser } from '@/lib/league/auth'
import { loadMarkets, loadRanking, readWallet } from '@/lib/league/details'
import { leagueRoute, readBody } from '@/lib/league/http'
import { placeBet } from '@/lib/league/predictions'
import { readCurrentSeasonId } from '@/lib/league/queries'

export const dynamic = 'force-dynamic'

export const GET = leagueRoute(async (request) => {
  const [seasonId, user] = await Promise.all([readCurrentSeasonId(), getAuthenticatedWikiUser(request)])
  if (!seasonId) return { markets: [], ranking: [], wallet: null }
  const [markets, ranking, wallet] = await Promise.all([
    loadMarkets(seasonId, user?.id ?? null), loadRanking(seasonId), user ? readWallet(seasonId, user.id) : null,
  ])
  return { markets, ranking: ranking.map(({ name, balance }) => ({ name, balance })), wallet }
})

export const POST = leagueRoute(async (request) => {
  const user = await requireUser(request)
  const { marketId, optionKey, stake } = await readBody(request)
  return placeBet({ userId: user.id, marketId, optionKey, stake })
})

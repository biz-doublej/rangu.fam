import { leagueRoute } from '@/lib/league/http'
import { loadLeague, standingsOf } from '@/lib/league/queries'

export const dynamic = 'force-dynamic'

export const GET = leagueRoute(async () => {
  const bundle = await loadLeague()
  return bundle ? { season: bundle.season, teams: bundle.teams, standings: standingsOf(bundle) } : { season: null, teams: [], standings: [] }
})

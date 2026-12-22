import { loadGames } from '@/lib/league/details'
import { LeagueError, leagueRoute } from '@/lib/league/http'
import { loadLeague } from '@/lib/league/queries'

export const dynamic = 'force-dynamic'

export const GET = leagueRoute(async (_request, { id }) => {
  const match = (await loadLeague())?.matches.find((item) => item.id === id)
  if (!match) throw new LeagueError('경기를 찾을 수 없습니다.', 404)
  return { match, games: await loadGames([match.id]) }
})

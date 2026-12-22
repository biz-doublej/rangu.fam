import { LeagueError, leagueRoute } from '@/lib/league/http'
import { loadLeague } from '@/lib/league/queries'
import { MATCH_STAGES, type MatchStage } from '@/lib/league/types'

export const dynamic = 'force-dynamic'

export const GET = leagueRoute(async (request) => {
  const stage = request.nextUrl.searchParams.get('stage')
  if (stage && !MATCH_STAGES.includes(stage as MatchStage)) throw new LeagueError('없는 단계입니다.')
  const matches = (await loadLeague())?.matches ?? []
  return { matches: stage ? matches.filter((match) => match.stage === stage) : matches }
})

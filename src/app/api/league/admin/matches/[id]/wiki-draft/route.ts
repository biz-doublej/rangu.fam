import { requireMatchAdmin } from '@/lib/league/adminMatch'
import { loadChampions } from '@/lib/league/ddragon'
import { loadHighlights, readGames, readMatchSeason } from '@/lib/league/details'
import { LeagueError, leagueRoute } from '@/lib/league/http'
import { readBundle } from '@/lib/league/queries'
import { buildWikiDraft } from '@/lib/league/wikiDraft'

export const dynamic = 'force-dynamic'

/** 끝난 경기의 위키 문서 초안. 위키에는 아무것도 쓰지 않는다. */
export const GET = leagueRoute(async (request, { id }) => {
  await requireMatchAdmin(request, id)
  const seasonId = await readMatchSeason(id)
  const bundle = seasonId ? await readBundle(seasonId) : null
  const match = bundle?.matches.find((item) => item.id === id)
  if (!bundle || !match) throw new LeagueError('경기를 찾을 수 없습니다.', 404)
  if (match.status !== 'done') throw new LeagueError('결과를 확정한 경기만 문서로 만들 수 있습니다.', 409)
  const [games, champions, highlights] = await Promise.all([readGames([id]), loadChampions(), loadHighlights(bundle.season.id)])
  return buildWikiDraft({ bundle, match, games, champions, award: highlights.awards.find((award) => award.matchId === id) ?? null, clips: highlights.clips.filter((clip) => clip.matchId === id) })
})

import { requireMatchAdmin } from '@/lib/league/adminMatch'
import { deleteGame, saveGame } from '@/lib/league/games'
import { leagueRoute, readBody } from '@/lib/league/http'

export const dynamic = 'force-dynamic'

export const PUT = leagueRoute(async (request, { id, no }) => {
  await requireMatchAdmin(request, id)
  const game = await saveGame(id, Number(no), await readBody(request))
  return { id: game.id }
})

export const DELETE = leagueRoute(async (request, { id, no }) => {
  await requireMatchAdmin(request, id)
  await deleteGame(id, Number(no))
  return {}
})

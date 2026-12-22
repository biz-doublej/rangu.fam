import { loadChampions } from '@/lib/league/ddragon'
import { leagueRoute } from '@/lib/league/http'

export const dynamic = 'force-dynamic'

export const GET = leagueRoute(() => loadChampions())

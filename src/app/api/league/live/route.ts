import { leagueRoute } from '@/lib/league/http'
import { loadLive } from '@/lib/league/queries'

export const dynamic = 'force-dynamic'

/** 15초 폴링용. DB 조회는 10초 캐시한다. */
export const GET = leagueRoute(() => loadLive())

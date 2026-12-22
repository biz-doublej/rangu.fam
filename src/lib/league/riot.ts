import { and, eq, isNotNull, isNull, lt, or } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { leaguePlayers } from '@/db/schema/league'
import { LeagueError } from './http'
import type { TierInfo } from './types'

/** 등록된 Riot ID 로 솔로 랭크 티어를 읽는다. RIOT_API_KEY 가 없으면 기능 전체를 숨긴다. */
const TIER_TTL_MS = 24 * 60 * 60 * 1000

export const riotEnabled = () => Boolean(process.env.RIOT_API_KEY)

async function riotGet<T>(url: string): Promise<T | null> {
  const response = await fetch(url, { headers: { 'X-Riot-Token': process.env.RIOT_API_KEY! }, cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => {
    throw new LeagueError('Riot 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 502)
  })
  if (response.status === 404) return null
  if (response.status === 401 || response.status === 403) throw new LeagueError('Riot API 키가 만료됐거나 올바르지 않습니다.', 502)
  if (response.status === 429) throw new LeagueError('Riot 요청 한도에 걸렸습니다. 잠시 뒤 다시 누르면 남은 선수부터 이어서 읽습니다.', 503)
  if (!response.ok) throw new LeagueError('Riot 서버가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요.', 502)
  return response.json() as Promise<T>
}

export async function fetchTier(player: { riotGameName: string; riotTagLine: string; puuid: string | null }): Promise<{ puuid: string; tier: TierInfo | null } | null> {
  const puuid = player.puuid ?? (await riotGet<{ puuid: string }>(
    `https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(player.riotGameName)}/${encodeURIComponent(player.riotTagLine)}`
  ))?.puuid
  if (!puuid) return null
  const entries = await riotGet<Array<{ queueType: string; tier: string; rank: string; leaguePoints: number }>>(`https://kr.api.riotgames.com/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`)
  const solo = entries?.find((entry) => entry.queueType === 'RANKED_SOLO_5x5')
  return { puuid, tier: solo ? { tier: solo.tier, rank: solo.rank, lp: solo.leaguePoints } : null }
}

/** 하루가 지난 티어만 새로 읽는다. 찾지 못한 Riot ID 의 닉네임을 돌려준다. */
export async function refreshTiers(seasonId: string, now = new Date(), db = getDb()) {
  if (!riotEnabled()) throw new LeagueError('Riot API 키가 설정되지 않았습니다.', 503)
  const players = await db.select().from(leaguePlayers).where(and(
    eq(leaguePlayers.seasonId, seasonId), isNotNull(leaguePlayers.riotGameName), isNotNull(leaguePlayers.riotTagLine),
    or(isNull(leaguePlayers.tierCachedAt), lt(leaguePlayers.tierCachedAt, new Date(now.getTime() - TIER_TTL_MS)))
  ))
  const missing: string[] = []
  let updated = 0
  for (const player of players) {
    const found = await fetchTier({ riotGameName: player.riotGameName!, riotTagLine: player.riotTagLine!, puuid: player.puuid })
    if (!found) missing.push(player.nickname)
    else {
      await db.update(leaguePlayers).set({ puuid: found.puuid, tierCache: found.tier, tierCachedAt: now }).where(eq(leaguePlayers.id, player.id))
      updated += 1
    }
  }
  return { updated, missing }
}

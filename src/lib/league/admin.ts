import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { getDb, type DB } from '@/db/client'
import { leagueAdmins, leagueCheers, leagueClips, leagueMatches, leaguePlayers, leagueSeasons, leagueTeams } from '@/db/schema/league'
import { wikiUsers } from '@/db/schema/wiki'
import { readMarkets } from './details'
import { LeagueError } from './http'
import { readBundle, toSeasonView } from './queries'
import { createMatch, deleteMatch, syncPlayoffs, updateMatch } from './matches'
import type { Tx } from './predictions'
import { riotEnabled } from './riot'
import { DEFAULT_RULES } from './types'
import { clipProvider, isUuid, type EditableResource } from './validate'

const TABLES = { seasons: leagueSeasons, teams: leagueTeams, players: leaguePlayers, matches: leagueMatches, clips: leagueClips } as const
type Values = Record<string, any>

export function assertUuid(value: string): string {
  if (!isUuid(value)) throw new LeagueError('잘못된 식별자입니다.')
  return value
}

/** 고치려는 항목이 속한 시즌. 권한을 그 시즌 기준으로 확인하기 위해 먼저 읽는다. */
export async function seasonOf(resource: EditableResource | 'cheers', id: string, db = getDb()): Promise<string> {
  assertUuid(id)
  if (resource === 'seasons') return id
  const table = resource === 'cheers' ? leagueCheers : TABLES[resource]
  const [row] = await db.select({ seasonId: (table as typeof leagueTeams).seasonId }).from(table as typeof leagueTeams).where(eq(table.id, id)).limit(1)
  if (!row) throw new LeagueError('항목을 찾을 수 없습니다.', 404)
  return row.seasonId
}

/** 다른 시즌의 팀·경기·선수를 연결하지 못하게 한다. */
async function assertSameSeason(db: DB | Tx, seasonId: string, values: Values) {
  const teamIds = Array.from(new Set([values.teamId, values.blueTeamId, values.redTeamId].filter(Boolean))) as string[]
  if (teamIds.length) {
    const rows = await db.select({ id: leagueTeams.id }).from(leagueTeams).where(and(eq(leagueTeams.seasonId, seasonId), inArray(leagueTeams.id, teamIds)))
    if (rows.length !== teamIds.length) throw new LeagueError('이 시즌의 팀이 아닙니다.')
  }
  for (const [id, table, label] of [[values.matchId, leagueMatches, '경기'], [values.playerId, leaguePlayers, '선수']] as const) {
    if (!id) continue
    const [row] = await db.select({ id: table.id }).from(table as typeof leaguePlayers).where(and(eq(table.id, id), eq(table.seasonId, seasonId))).limit(1)
    if (!row) throw new LeagueError(`이 시즌의 ${label}가 아닙니다.`)
  }
}

const clipFields = (values: Values) => {
  if (!values.url) return values
  const provider = clipProvider(values.url)
  if (!provider) throw new LeagueError('유튜브·치지직·SOOP 주소만 등록할 수 있습니다.')
  return { ...values, provider }
}

export async function createResource(resource: EditableResource, seasonId: string | null, values: Values, db = getDb()) {
  if (resource === 'seasons') {
    const [season] = await db.insert(leagueSeasons).values({ rules: DEFAULT_RULES, ...values } as typeof leagueSeasons.$inferInsert).returning()
    return season
  }
  if (!seasonId) throw new LeagueError('시즌을 골라 주세요.')
  await assertSameSeason(db, seasonId, values)
  if (resource === 'matches') return db.transaction((tx) => createMatch(tx, seasonId, values))
  if (resource === 'clips') values = clipFields(values)
  const [row] = await db.insert(TABLES[resource] as typeof leagueTeams).values({ ...values, seasonId } as typeof leagueTeams.$inferInsert).returning()
  return row
}

export async function updateResource(resource: EditableResource, id: string, seasonId: string, values: Values, db = getDb()) {
  await assertSameSeason(db, seasonId, values)
  if (resource === 'clips') {
    const [row] = await db.update(leagueClips).set(clipFields(values)).where(eq(leagueClips.id, id)).returning()
    return row
  }
  if (resource === 'matches') return updateMatch(id, values, db)
  if (resource === 'seasons') {
    return db.transaction(async (tx) => {
      const [season] = await tx.update(leagueSeasons).set({ ...values, updatedAt: new Date() }).where(eq(leagueSeasons.id, id)).returning()
      // 동점 순서나 승점이 바뀌면 플레이오프 대진이 정해질 수 있다
      if (values.rules) await syncPlayoffs(tx, id)
      return season
    })
  }
  if (resource === 'players' && ('riotGameName' in values || 'riotTagLine' in values)) {
    // Riot ID 가 바뀌면 예전 계정의 티어를 버린다
    const [current] = await db.select().from(leaguePlayers).where(eq(leaguePlayers.id, id)).limit(1)
    const changed = (['riotGameName', 'riotTagLine'] as const).some((key) => key in values && values[key] !== current?.[key])
    if (changed) values = { ...values, puuid: null, tierCache: null, tierCachedAt: null }
  }
  const table = TABLES[resource] as typeof leagueTeams
  const [row] = await db.update(table).set({ ...values, updatedAt: new Date() }).where(eq(table.id, id)).returning()
  return row
}

export async function deleteResource(resource: EditableResource, id: string, db = getDb()) {
  if (resource === 'matches') return deleteMatch(id, db)
  await db.delete(TABLES[resource] as typeof leagueTeams).where(eq(TABLES[resource].id, id))
}

export async function setCheerHidden(id: string, isHidden: boolean, db = getDb()) {
  await db.update(leagueCheers).set({ isHidden }).where(eq(leagueCheers.id, id))
}

export async function addLeagueAdmin(seasonId: string, username: unknown, db = getDb()) {
  if (typeof username !== 'string' || !username.trim()) throw new LeagueError('위키 사용자 이름을 입력해 주세요.')
  const [user] = await db.select({ id: wikiUsers.id }).from(wikiUsers).where(eq(wikiUsers.username, username.trim())).limit(1)
  if (!user) throw new LeagueError('그런 위키 사용자가 없습니다.', 404)
  await db.insert(leagueAdmins).values({ seasonId, wikiUserId: user.id }).onConflictDoNothing()
}
export async function removeLeagueAdmin(seasonId: string, wikiUserId: string, db = getDb()) {
  await db.delete(leagueAdmins).where(and(eq(leagueAdmins.seasonId, seasonId), eq(leagueAdmins.wikiUserId, assertUuid(wikiUserId))))
}

/** 관리자 화면용. 준비 중 시즌과 숨긴 응원까지 캐시 없이 읽는다. */
export async function readOverview(seasonId: string, db = getDb()) {
  const [bundle, cheers, admins, playerLinks, clips, markets] = await Promise.all([
    readBundle(seasonId, db),
    db.select({ id: leagueCheers.id, teamId: leagueCheers.teamId, body: leagueCheers.body, isHidden: leagueCheers.isHidden, createdAt: leagueCheers.createdAt, username: wikiUsers.username })
      .from(leagueCheers).leftJoin(wikiUsers, eq(wikiUsers.id, leagueCheers.userId)).where(eq(leagueCheers.seasonId, seasonId)).orderBy(desc(leagueCheers.createdAt)).limit(200),
    db.select({ id: leagueAdmins.wikiUserId, username: wikiUsers.username, displayName: wikiUsers.displayName })
      .from(leagueAdmins).leftJoin(wikiUsers, eq(wikiUsers.id, leagueAdmins.wikiUserId)).where(eq(leagueAdmins.seasonId, seasonId)),
    db.select({ id: leaguePlayers.id, riotGameName: leaguePlayers.riotGameName, riotTagLine: leaguePlayers.riotTagLine }).from(leaguePlayers).where(eq(leaguePlayers.seasonId, seasonId)),
    db.select().from(leagueClips).where(eq(leagueClips.seasonId, seasonId)).orderBy(desc(leagueClips.createdAt)),
    readMarkets(seasonId, db),
  ])
  return { bundle, cheers, admins, playerLinks, clips, markets, riotEnabled: riotEnabled() }
}

export async function listSeasons(db = getDb()) {
  return (await db.select().from(leagueSeasons).orderBy(asc(leagueSeasons.createdAt))).map(toSeasonView)
}

import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm'
import { getDb, type DB } from '@/db/client'
import { leagueAdmins, leagueCheers, leagueClips, leagueMatches, leaguePlayers, leagueSeasons, leagueTeams } from '@/db/schema/league'
import { wikiUsers } from '@/db/schema/wiki'
import { readMarkets } from './details'
import { LeagueError } from './http'
import { readBundle, toSeasonView } from './queries'
import { createMatch, deleteMatch, syncPlayoffs, updateMatch } from './matches'
import type { Tx } from './predictions'
import { riotEnabled } from './riot'
import { rosterConflict, type RosterEntry } from './roster'
import { firstMatchAt, isRosterLocked } from './schedule'
import { DEFAULT_RULES, isStaff } from './types'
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

async function assertSeasonTeams(db: DB | Tx, seasonId: string, ids: string[]) {
  const teamIds = Array.from(new Set(ids))
  if (!teamIds.length) return
  const rows = await db.select({ id: leagueTeams.id }).from(leagueTeams).where(and(eq(leagueTeams.seasonId, seasonId), inArray(leagueTeams.id, teamIds)))
  if (rows.length !== teamIds.length) throw new LeagueError('이 시즌의 팀이 아닙니다.')
}

/** 다른 시즌의 팀·경기·선수를 연결하지 못하게 한다. */
async function assertSameSeason(db: DB | Tx, seasonId: string, values: Values) {
  await assertSeasonTeams(db, seasonId, [values.teamId, values.blueTeamId, values.redTeamId].filter(Boolean))
  for (const [id, table, label] of [[values.matchId, leagueMatches, '경기'], [values.playerId, leaguePlayers, '선수']] as const) {
    if (!id) continue
    const [row] = await db.select({ id: table.id }).from(table as typeof leaguePlayers).where(and(eq(table.id, id), eq(table.seasonId, seasonId))).limit(1)
    if (!row) throw new LeagueError(`이 시즌의 ${label}가 아닙니다.`)
  }
}

/** 시즌 행을 잠그고 명단 확정일이 지났는지 본다. 명단 검사와 저장을 한 줄로 세우기 위해 잠근다. */
async function lockRoster(tx: Tx, seasonId: string): Promise<boolean> {
  const [season] = await tx.select().from(leagueSeasons).where(eq(leagueSeasons.id, seasonId)).for('update')
  if (!season) throw new LeagueError('시즌을 찾을 수 없습니다.', 404)
  const matches = await tx.select({ stage: leagueMatches.stage, status: leagueMatches.status, scheduledAt: leagueMatches.scheduledAt }).from(leagueMatches).where(eq(leagueMatches.seasonId, seasonId))
  return isRosterLocked(firstMatchAt(season, matches))
}

/** 명단 확정 뒤에는 운영위 승인 사유가 있어야 바꾼다(제8·9·11조). 이미 적힌 사유는 이번 변경의 승인이 아니다. */
function assertApproved(locked: boolean, values: Values, what: string) {
  if (locked && !values.approvalNote) throw new LeagueError(`명단 확정일이 지나 ${what} 바꾸려면 운영위원회 승인 사유를 적어야 합니다.`, 409)
}
/** 비워 둔 승인 사유로 예전 사유를 지우지 않는다. */
const keepNote = ({ approvalNote, ...values }: Values): Values => (approvalNote ? { ...values, approvalNote } : values)

const ROSTER_FIELDS = ['teamId', 'nickname', 'riotGameName', 'riotTagLine', 'isActive'] as const

async function savePlayer(seasonId: string, id: string | null, values: Values, db: DB) {
  return db.transaction(async (tx) => {
    const locked = await lockRoster(tx, seasonId)
    const everyone = await tx.select().from(leaguePlayers).where(eq(leaguePlayers.seasonId, seasonId))
    const current = everyone.find((player) => player.id === id)
    if (id && !current) throw new LeagueError('항목을 찾을 수 없습니다.', 404)
    const next = { isCaptain: false, isMember: false, isActive: true, ...current, ...values } as RosterEntry
    const conflict = rosterConflict(next, everyone.filter((player) => player.id !== id) as RosterEntry[])
    if (conflict) throw new LeagueError(conflict, 409)
    const changed = !current || ROSTER_FIELDS.some((key) => key in values && values[key] !== current[key]) || isStaff(next.role) !== isStaff(current.role)
    if (changed) assertApproved(locked, values, '명단을')
    // 주장은 팀에 한 명이다. 새로 정하면 앞사람은 내려온다(제5·12조)
    if (next.isCaptain) await tx.update(leaguePlayers).set({ isCaptain: false, updatedAt: new Date() }).where(and(eq(leaguePlayers.teamId, next.teamId), eq(leaguePlayers.isCaptain, true), id ? ne(leaguePlayers.id, id) : undefined))
    let fields = keepNote(values)
    if (!current) {
      const [row] = await tx.insert(leaguePlayers).values({ ...fields, seasonId } as typeof leaguePlayers.$inferInsert).returning()
      return row
    }
    // Riot ID 가 바뀌면 예전 계정의 티어를 버린다
    if ((['riotGameName', 'riotTagLine'] as const).some((key) => key in values && values[key] !== current[key])) fields = { ...fields, puuid: null, tierCache: null, tierCachedAt: null }
    const [row] = await tx.update(leaguePlayers).set({ ...fields, updatedAt: new Date() }).where(eq(leaguePlayers.id, current.id)).returning()
    return row
  })
}

async function saveTeam(seasonId: string, id: string | null, values: Values, db: DB) {
  return db.transaction(async (tx) => {
    const locked = await lockRoster(tx, seasonId)
    const everyone = await tx.select().from(leagueTeams).where(eq(leagueTeams.seasonId, seasonId))
    const current = everyone.find((team) => team.id === id)
    if (id && !current) throw new LeagueError('항목을 찾을 수 없습니다.', 404)
    const others = everyone.filter((team) => team.id !== id)
    const next = { ...current, ...values }
    if (others.some((team) => team.name === next.name)) throw new LeagueError('이미 있는 팀 이름입니다.', 409)
    // 라이트·다크 색은 같은 팀 컬러의 두 표현이라 따로 비교한다
    const twin = others.find((team) => team.color === next.color || team.colorDark === next.colorDark)
    if (twin) throw new LeagueError(`${twin.name} 팀과 팀 컬러가 완전히 같습니다. 조금이라도 다른 색을 골라 주세요.`, 409)
    if (current && (['name', 'color', 'colorDark'] as const).some((key) => key in values && values[key] !== current[key])) assertApproved(locked, values, '팀명과 팀 컬러를')
    const { disbanded, ...rest } = keepNote(values)
    const fields: Values = disbanded === undefined ? rest : { ...rest, disbandedAt: disbanded ? current?.disbandedAt ?? new Date() : null }
    if (!current) {
      const [row] = await tx.insert(leagueTeams).values({ ...fields, seasonId } as typeof leagueTeams.$inferInsert).returning()
      return row
    }
    const [row] = await tx.update(leagueTeams).set({ ...fields, updatedAt: new Date() }).where(eq(leagueTeams.id, current.id)).returning()
    if (disbanded) await syncPlayoffs(tx, seasonId)
    return row
  })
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
  if (resource === 'players') return savePlayer(seasonId, null, values, db)
  if (resource === 'teams') return saveTeam(seasonId, null, values, db)
  values = clipFields(values)
  const [row] = await db.insert(leagueClips).values({ ...values, seasonId } as typeof leagueClips.$inferInsert).returning()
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
      if (values.rules) await assertSeasonTeams(tx, id, [...values.rules.manualOrder, ...values.rules.finalists])
      const [season] = await tx.update(leagueSeasons).set({ ...values, updatedAt: new Date() }).where(eq(leagueSeasons.id, id)).returning()
      // 동률 순서나 진출팀이 바뀌면 파이널 라운드 대진이 정해질 수 있다
      if (values.rules) await syncPlayoffs(tx, id)
      return season
    })
  }
  return resource === 'players' ? savePlayer(seasonId, id, values, db) : saveTeam(seasonId, id, values, db)
}

export async function deleteResource(resource: EditableResource, id: string, db = getDb()) {
  if (resource === 'matches') return deleteMatch(id, db)
  if (resource === 'players') {
    const seasonId = await seasonOf(resource, id, db)
    return db.transaction(async (tx) => {
      if (await lockRoster(tx, seasonId)) throw new LeagueError('명단 확정일이 지나 지울 수 없습니다. 운영위원회 승인 사유를 적고 명단에서 빼 주세요.', 409)
      await tx.delete(leaguePlayers).where(eq(leaguePlayers.id, id))
    })
  }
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
    db.select({ id: leaguePlayers.id, riotGameName: leaguePlayers.riotGameName, riotTagLine: leaguePlayers.riotTagLine, approvalNote: leaguePlayers.approvalNote }).from(leaguePlayers).where(eq(leaguePlayers.seasonId, seasonId)),
    db.select().from(leagueClips).where(eq(leagueClips.seasonId, seasonId)).orderBy(desc(leagueClips.createdAt)),
    readMarkets(seasonId, db),
  ])
  return { bundle, cheers, admins, playerLinks, clips, markets, riotEnabled: riotEnabled() }
}

export async function listSeasons(db = getDb()) {
  return (await db.select().from(leagueSeasons).orderBy(asc(leagueSeasons.createdAt))).map(toSeasonView)
}

import { and, eq } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { leagueDraftActions, leagueGames, leaguePlayerStats, leaguePlayers } from '@/db/schema/league'
import { matchScore } from './bracket'
import { DRAFT_STEPS, NO_BAN } from './draft'
import { LeagueError } from './http'
import { applyMatchChange, lockMatch } from './matches'
import { isStaff, type GoldPoint, type MatchObjectives, type Side, type SideObjectives } from './types'
import { imageUrl, intIn, isUuid } from './validate'

export interface StatLine {
  playerId: string
  championKey: string
  kills: number
  deaths: number
  assists: number
  cs: number
  gold: number
  damage: number
  visionScore: number
}
export interface GameInput {
  /** 이 세트에서 블루 진영을 쓴 팀 */
  blueTeamId: string
  winnerTeamId: string | null
  durationSec: number | null
  blueKills: number
  redKills: number
  blueGold: number
  redGold: number
  objectives: MatchObjectives
  goldTimeline: GoldPoint[] | null
  screenshotUrl: string | null
  draft: Array<{ order: number; championKey: string }>
  stats: StatLine[]
}

const DRAGONS = ['fire', 'water', 'earth', 'air', 'hextech', 'chemtech', 'elder']
const fail = (message: string): never => { throw new LeagueError(message) }
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})
const list = (value: unknown, max: number, label: string): unknown[] => {
  const items = value ?? []
  return Array.isArray(items) && items.length <= max ? items : fail(`${label} 형식이 올바르지 않습니다.`)
}
/** 비워 두면 0 */
const count = (value: unknown, max: number, label: string) => (value === undefined || value === null || value === '' ? 0 : intIn(0, max)(value, label))
const champion = (value: unknown): string =>
  typeof value === 'string' && /^[A-Za-z0-9]{1,24}$/.test(value) ? value : fail('챔피언을 다시 골라 주세요.')

function sideObjectives(value: unknown, side: string): SideObjectives {
  const input = record(value)
  const dragons = list(input.dragons, 12, `${side} 용`)
  if (dragons.some((dragon) => !DRAGONS.includes(dragon as string))) fail(`${side} 용 종류가 올바르지 않습니다.`)
  return {
    dragons: dragons as string[],
    heralds: count(input.heralds, 2, `${side} 전령`),
    grubs: count(input.grubs, 6, `${side} 유충`),
    barons: count(input.barons, 10, `${side} 바론`),
    towers: count(input.towers, 11, `${side} 타워`),
    inhibs: count(input.inhibs, 30, `${side} 억제기`),
  }
}

/** 세트 결과 입력을 검사한다. */
export function parseGame(input: Record<string, unknown>, teams: { blueTeamId: string; redTeamId: string }): GameInput {
  const ids = [teams.blueTeamId, teams.redTeamId]
  const { blueTeamId, winnerTeamId } = input
  if (!ids.includes(blueTeamId as string)) fail('블루 진영 팀을 골라 주세요.')
  if (winnerTeamId && !ids.includes(winnerTeamId as string)) fail('이긴 팀을 다시 골라 주세요.')

  const draft = list(input.draft, DRAFT_STEPS.length, '밴픽').map((item) => ({
    order: intIn(1, DRAFT_STEPS.length)(record(item).order, '밴픽 순서'),
    championKey: champion(record(item).championKey),
  }))
  if (new Set(draft.map((item) => item.order)).size !== draft.length) fail('밴픽 순서가 겹칩니다.')
  if (draft.some((item) => item.championKey === NO_BAN && DRAFT_STEPS[item.order - 1].type === 'pick')) fail('픽은 비워 둘 수 없습니다.')
  const chosen = draft.filter((item) => item.championKey !== NO_BAN).map((item) => item.championKey)
  if (new Set(chosen).size !== chosen.length) fail('같은 챔피언이 밴픽에 두 번 들어 있습니다.')

  const stats = list(input.stats, 10, '선수 기록').map((item): StatLine => {
    const line = record(item)
    if (!isUuid(line.playerId)) fail('선수를 골라 주세요.')
    return {
      playerId: line.playerId as string,
      championKey: champion(line.championKey),
      kills: count(line.kills, 100, '킬'),
      deaths: count(line.deaths, 100, '데스'),
      assists: count(line.assists, 200, '어시스트'),
      cs: count(line.cs, 2000, 'CS'),
      gold: count(line.gold, 100_000, '골드'),
      damage: count(line.damage, 500_000, '딜량'),
      visionScore: count(line.visionScore, 500, '시야 점수'),
    }
  })
  if (new Set(stats.map((line) => line.playerId)).size !== stats.length) fail('같은 선수가 두 번 들어 있습니다.')

  const timeline = list(input.goldTimeline, 120, '골드 차이')
    .map((item) => ({ min: intIn(0, 120)(record(item).min, '골드 차이 시각'), diff: intIn(-50_000, 50_000)(record(item).diff, '골드 차이') }))
    .sort((a, b) => a.min - b.min)
  if (new Set(timeline.map((point) => point.min)).size !== timeline.length) fail('골드 차이에 같은 시각이 두 번 들어 있습니다.')

  const objectives = record(input.objectives)
  const firstBlood = objectives.firstBlood
  return {
    blueTeamId: blueTeamId as string,
    winnerTeamId: (winnerTeamId as string) || null,
    durationSec: input.durationSec ? intIn(60, 7200)(input.durationSec, '경기 시간(초)') : null,
    blueKills: count(input.blueKills, 200, '블루 킬'),
    redKills: count(input.redKills, 200, '레드 킬'),
    blueGold: count(input.blueGold, 300_000, '블루 골드'),
    redGold: count(input.redGold, 300_000, '레드 골드'),
    objectives: {
      blue: sideObjectives(objectives.blue, '블루'),
      red: sideObjectives(objectives.red, '레드'),
      firstBlood: firstBlood === 'blue' || firstBlood === 'red' ? firstBlood : null,
    },
    goldTimeline: timeline.length ? timeline : null,
    screenshotUrl: input.screenshotUrl ? imageUrl(input.screenshotUrl, '스코어보드 사진') : null,
    draft,
    stats,
  }
}

async function lockForEntry(tx: Parameters<typeof lockMatch>[0], matchId: string, gameNo: number) {
  const match = await lockMatch(tx, matchId)
  if (match.status === 'done') throw new LeagueError('끝난 경기입니다. 결과 정정을 먼저 눌러 주세요.', 409)
  if (match.status === 'canceled') throw new LeagueError('취소된 경기입니다.', 409)
  const { blueTeamId, redTeamId } = match
  if (!blueTeamId || !redTeamId) throw new LeagueError('두 팀이 정해지지 않았습니다.', 409)
  if (!Number.isInteger(gameNo) || gameNo < 1 || gameNo > match.bestOf) throw new LeagueError(`${match.bestOf}세트까지 입력할 수 있습니다.`)
  return { ...match, blueTeamId, redTeamId }
}
type Entry = Awaited<ReturnType<typeof lockForEntry>>

/** 세트 결과로 경기 스코어를 맞춘다. 결과가 들어온 경기는 진행 중으로 바꿔 예측을 잠근다. */
async function syncScore(tx: Parameters<typeof lockMatch>[0], match: Entry) {
  const games = await tx.select({ winnerTeamId: leagueGames.winnerTeamId }).from(leagueGames).where(eq(leagueGames.matchId, match.id))
  const { scoreBlue, scoreRed } = matchScore({ ...match, games })
  await applyMatchChange(tx, match, { scoreBlue, scoreRed, ...(games.length ? { status: 'live' } : {}) })
}

/** 세트 하나를 통째로 저장한다. 밴픽과 선수 기록은 새 내용으로 바꾼다. */
export async function saveGame(matchId: string, gameNo: number, body: Record<string, unknown>, db = getDb()) {
  return db.transaction(async (tx) => {
    const match = await lockForEntry(tx, matchId, gameNo)
    const { draft, stats, ...game } = parseGame(body, match)
    const redTeamId = game.blueTeamId === match.blueTeamId ? match.redTeamId : match.blueTeamId
    const teamOf = (side: Side) => (side === 'blue' ? game.blueTeamId : redTeamId)
    const players = await tx.select({ id: leaguePlayers.id, teamId: leaguePlayers.teamId, role: leaguePlayers.role }).from(leaguePlayers).where(eq(leaguePlayers.seasonId, match.seasonId))
    const lines = stats.map((line) => {
      const player = players.find((item) => item.id === line.playerId)
      const teamId = player?.teamId
      if (player && isStaff(player.role)) throw new LeagueError('감독과 코치는 경기 기록에 넣을 수 없습니다.')
      if (teamId !== game.blueTeamId && teamId !== redTeamId) throw new LeagueError('이 경기에 나온 팀의 선수가 아닙니다.')
      return { ...line, teamId: teamId! }
    })
    for (const side of ['blue', 'red'] as const) {
      if (lines.filter((line) => line.teamId === teamOf(side)).length > 5) throw new LeagueError('한 팀에 다섯 명까지 입력할 수 있습니다.')
    }

    const values = { ...game, redTeamId, source: 'manual' }
    const [saved] = await tx.insert(leagueGames).values({ matchId, gameNo, ...values })
      .onConflictDoUpdate({ target: [leagueGames.matchId, leagueGames.gameNo], set: { ...values, updatedAt: new Date() } }).returning()
    await tx.delete(leagueDraftActions).where(eq(leagueDraftActions.gameId, saved.id))
    await tx.delete(leaguePlayerStats).where(eq(leaguePlayerStats.gameId, saved.id))
    if (draft.length) {
      await tx.insert(leagueDraftActions).values(draft.map(({ order, championKey }) => {
        const { side, type } = DRAFT_STEPS[order - 1]
        const playedBy = type === 'pick' ? lines.find((line) => line.teamId === teamOf(side) && line.championKey === championKey) : undefined
        return { gameId: saved.id, order, side, type, championKey, playerId: playedBy?.playerId ?? null }
      }))
    }
    if (lines.length) await tx.insert(leaguePlayerStats).values(lines.map((line) => ({ ...line, gameId: saved.id })))
    await syncScore(tx, match)
    return saved
  })
}

export async function deleteGame(matchId: string, gameNo: number, db = getDb()) {
  await db.transaction(async (tx) => {
    const match = await lockForEntry(tx, matchId, gameNo)
    const rows = await tx.delete(leagueGames).where(and(eq(leagueGames.matchId, matchId), eq(leagueGames.gameNo, gameNo))).returning({ id: leagueGames.id })
    if (!rows.length) throw new LeagueError('세트 기록을 찾을 수 없습니다.', 404)
    await syncScore(tx, match)
  })
}

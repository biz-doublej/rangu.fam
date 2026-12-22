import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { GoldPoint, LeagueRules, MarketOption, MatchObjectives, TierInfo } from '@/lib/league/types'

/**
 * 작업공작소 리그컵(/league).
 *
 * - 사용자 참조는 전부 wiki_users.id 를 가리키는 soft ref (FK 없음).
 * - 포인트 잔액은 저장하지 않는다. league_points_ledger 의 sum(delta) 가 잔액이다.
 * - 플레이오프 경기는 대진이 정해지기 전에 만들어지므로 팀과 일정이 비어 있을 수 있다.
 */
const id = () => uuid('id').primaryKey().defaultRandom()
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()

export const leagueSeasons = pgTable('league_seasons', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  status: text('status').notNull().default('draft'), // 'draft'|'regular'|'playoffs'|'done'
  rules: jsonb('rules').notNull().$type<LeagueRules>(),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const leagueTeams = pgTable(
  'league_teams',
  {
    id: id(),
    seasonId: uuid('season_id').notNull().references(() => leagueSeasons.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    shortName: text('short_name').notNull(), // 4자 이하
    color: text('color').notNull(), // 라이트 화면용 hex
    colorDark: text('color_dark').notNull(), // 다크 화면용 hex
    emblemUrl: text('emblem_url'),
    motto: text('motto'),
    intro: text('intro'),
    sortOrder: integer('sort_order').notNull().default(0),
    /** 해체를 선언한 시각(규정 제45·46조). 치른 경기 기록은 그대로 둔다. */
    disbandedAt: timestamp('disbanded_at', { withTimezone: true }),
    /** 명단 확정 뒤 팀명·컬러를 바꾼 운영위 승인 사유. 공개하지 않는다. */
    approvalNote: text('approval_note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ seasonSlugUnique: uniqueIndex('league_teams_season_slug_unique').on(t.seasonId, t.slug) })
)

export const leaguePlayers = pgTable(
  'league_players',
  {
    id: id(),
    seasonId: uuid('season_id').notNull().references(() => leagueSeasons.id, { onDelete: 'cascade' }),
    teamId: uuid('team_id').notNull().references(() => leagueTeams.id, { onDelete: 'cascade' }),
    wikiUserId: uuid('wiki_user_id'),
    nickname: text('nickname').notNull(),
    riotGameName: text('riot_game_name'),
    riotTagLine: text('riot_tag_line'),
    puuid: text('puuid'),
    role: text('role').notNull().default('SUB'), // 'TOP'|'JGL'|'MID'|'ADC'|'SUP'|'SUB'|'HEAD'(감독)|'COACH'
    isCaptain: boolean('is_captain').notNull().default(false),
    /** 작업공작소 소속. 팀마다 한 명 이상이어야 한다(제4조). */
    isMember: boolean('is_member').notNull().default(false),
    /** false 면 명단에서 빠진 사람. 이미 뛴 경기 기록 때문에 행은 남긴다. */
    isActive: boolean('is_active').notNull().default(true),
    /** 명단 확정 뒤 변경을 허락한 운영위 승인 사유(제9조). 부상 등 개인 사정이라 공개하지 않는다. */
    approvalNote: text('approval_note'),
    tierCache: jsonb('tier_cache').$type<TierInfo | null>(),
    tierCachedAt: timestamp('tier_cached_at', { withTimezone: true }),
    mostChamps: text('most_champs').array().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ teamIdx: index('league_players_team_idx').on(t.teamId) })
)

export const leagueMatches = pgTable(
  'league_matches',
  {
    id: id(),
    seasonId: uuid('season_id').notNull().references(() => leagueSeasons.id, { onDelete: 'cascade' }),
    stage: text('stage').notNull().default('regular'), // 'regular'|'tiebreak'|'semi'|'final'|'event'
    round: integer('round').notNull().default(1),
    label: text('label'),
    blueTeamId: uuid('blue_team_id').references(() => leagueTeams.id, { onDelete: 'restrict' }),
    redTeamId: uuid('red_team_id').references(() => leagueTeams.id, { onDelete: 'restrict' }),
    bestOf: integer('best_of').notNull().default(1),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    status: text('status').notNull().default('scheduled'), // 'scheduled'|'live'|'done'|'canceled'
    winnerTeamId: uuid('winner_team_id'),
    scoreBlue: integer('score_blue').notNull().default(0),
    scoreRed: integer('score_red').notNull().default(0),
    streamUrl: text('stream_url'),
    discordUrl: text('discord_url'),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }),
    /** 진행 중 일시 중단(제37조). LIVE 일 때만 참이다. */
    isPaused: boolean('is_paused').notNull().default(false),
    /** 관전·감독하는 운영위원 이름(제25조) */
    supervisor: text('supervisor'),
    outcome: text('outcome'), // null(정상)|'forfeit'(몰수)|'walkover'(상대 해체로 부전승)
    /** 몰수 사유. 공개한다. */
    outcomeNote: text('outcome_note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ seasonScheduleIdx: index('league_matches_season_schedule_idx').on(t.seasonId, t.scheduledAt) })
)

export const leagueGames = pgTable(
  'league_games',
  {
    id: id(),
    matchId: uuid('match_id').notNull().references(() => leagueMatches.id, { onDelete: 'cascade' }),
    gameNo: integer('game_no').notNull(),
    blueTeamId: uuid('blue_team_id').notNull(),
    redTeamId: uuid('red_team_id').notNull(),
    winnerTeamId: uuid('winner_team_id'),
    durationSec: integer('duration_sec'),
    blueKills: integer('blue_kills').notNull().default(0),
    redKills: integer('red_kills').notNull().default(0),
    blueGold: integer('blue_gold').notNull().default(0),
    redGold: integer('red_gold').notNull().default(0),
    objectives: jsonb('objectives').$type<MatchObjectives | null>(),
    goldTimeline: jsonb('gold_timeline').$type<GoldPoint[] | null>(),
    screenshotUrl: text('screenshot_url'),
    riotMatchId: text('riot_match_id'),
    source: text('source').notNull().default('manual'), // 'manual'|'riot'
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ matchGameUnique: uniqueIndex('league_games_match_no_unique').on(t.matchId, t.gameNo) })
)

export const leagueDraftActions = pgTable(
  'league_draft_actions',
  {
    id: id(),
    gameId: uuid('game_id').notNull().references(() => leagueGames.id, { onDelete: 'cascade' }),
    side: text('side').notNull(), // 'blue'|'red'
    type: text('type').notNull(), // 'ban'|'pick'
    order: integer('order').notNull(), // 1~20
    championKey: text('champion_key').notNull(),
    playerId: uuid('player_id'),
    createdAt: createdAt(),
  },
  (t) => ({ gameOrderUnique: uniqueIndex('league_draft_game_order_unique').on(t.gameId, t.order) })
)

export const leaguePlayerStats = pgTable(
  'league_player_stats',
  {
    id: id(),
    gameId: uuid('game_id').notNull().references(() => leagueGames.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id').notNull().references(() => leaguePlayers.id, { onDelete: 'restrict' }),
    teamId: uuid('team_id').notNull(),
    championKey: text('champion_key').notNull(),
    kills: integer('kills').notNull().default(0),
    deaths: integer('deaths').notNull().default(0),
    assists: integer('assists').notNull().default(0),
    cs: integer('cs').notNull().default(0),
    gold: integer('gold').notNull().default(0),
    damage: integer('damage').notNull().default(0),
    visionScore: integer('vision_score').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => ({ gamePlayerUnique: uniqueIndex('league_player_stats_game_player_unique').on(t.gameId, t.playerId) })
)

export const leaguePogVotes = pgTable(
  'league_pog_votes',
  {
    id: id(),
    matchId: uuid('match_id').notNull().references(() => leagueMatches.id, { onDelete: 'cascade' }),
    voterId: uuid('voter_id').notNull(),
    playerId: uuid('player_id').notNull().references(() => leaguePlayers.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ matchVoterUnique: uniqueIndex('league_pog_votes_match_voter_unique').on(t.matchId, t.voterId) })
)

/** 투표 마감 뒤 확정된 POG */
export const leaguePogAwards = pgTable('league_pog_awards', {
  matchId: uuid('match_id').primaryKey().references(() => leagueMatches.id, { onDelete: 'cascade' }),
  playerId: uuid('player_id').notNull().references(() => leaguePlayers.id, { onDelete: 'cascade' }),
  votes: integer('votes').notNull(),
  createdAt: createdAt(),
})

export const leaguePredictionMarkets = pgTable(
  'league_prediction_markets',
  {
    id: id(),
    matchId: uuid('match_id').notNull().references(() => leagueMatches.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // 'winner'|'first_blood'|'duration_30'|'score'
    options: jsonb('options').notNull().$type<MarketOption[]>(),
    locksAt: timestamp('locks_at', { withTimezone: true }), // 일정 미정이면 null, LIVE 전환 때 잠긴다
    status: text('status').notNull().default('open'), // 'open'|'locked'|'settled'|'void'
    resultKey: text('result_key'),
    /** 'correction' 이면 결과 정정 중이라 다시 정산할 수 있다. 'canceled' 는 끝난 무효. */
    voidReason: text('void_reason'),
    /** 정산 회차. 정정 뒤 재정산하면 1 늘고 원장 ref_id 에 붙는다. */
    settleRound: integer('settle_round').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ matchIdx: index('league_markets_match_idx').on(t.matchId, t.kind) })
)

export const leaguePredictions = pgTable(
  'league_predictions',
  {
    id: id(),
    marketId: uuid('market_id').notNull().references(() => leaguePredictionMarkets.id, { onDelete: 'restrict' }),
    userId: uuid('user_id').notNull(),
    optionKey: text('option_key').notNull(),
    stake: integer('stake').notNull(),
    payout: integer('payout'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    marketUserUnique: uniqueIndex('league_predictions_market_user_unique').on(t.marketId, t.userId),
    userIdx: index('league_predictions_user_idx').on(t.userId),
  })
)

export const leaguePointsLedger = pgTable(
  'league_points_ledger',
  {
    id: id(),
    seasonId: uuid('season_id').notNull().references(() => leagueSeasons.id, { onDelete: 'restrict' }),
    userId: uuid('user_id').notNull(),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(), // 'signup'|'daily'|'stake'|'payout'|'refund'|'admin'
    refType: text('ref_type'),
    /** 중복 지급을 막는 키. NULL 은 유니크 제약을 비켜 가므로 항상 채운다. */
    refId: text('ref_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    seasonUserIdx: index('league_ledger_season_user_idx').on(t.seasonId, t.userId),
    onceUnique: uniqueIndex('league_ledger_once_unique').on(t.seasonId, t.userId, t.reason, t.refId),
  })
)

export const leagueCheers = pgTable(
  'league_cheers',
  {
    id: id(),
    seasonId: uuid('season_id').notNull().references(() => leagueSeasons.id, { onDelete: 'cascade' }),
    teamId: uuid('team_id').notNull().references(() => leagueTeams.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    body: text('body').notNull(), // 80자 이하
    isHidden: boolean('is_hidden').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => ({
    seasonCreatedIdx: index('league_cheers_season_created_idx').on(t.seasonId, t.createdAt),
    userCreatedIdx: index('league_cheers_user_created_idx').on(t.userId, t.createdAt),
  })
)

export const leagueClips = pgTable(
  'league_clips',
  {
    id: id(),
    seasonId: uuid('season_id').notNull().references(() => leagueSeasons.id, { onDelete: 'cascade' }),
    matchId: uuid('match_id').references(() => leagueMatches.id, { onDelete: 'set null' }),
    gameId: uuid('game_id').references(() => leagueGames.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    url: text('url').notNull(),
    provider: text('provider').notNull(), // 'youtube'|'chzzk'|'soop'
    playerId: uuid('player_id').references(() => leaguePlayers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => ({ seasonCreatedIdx: index('league_clips_season_created_idx').on(t.seasonId, t.createdAt) })
)

/** 위키 admin/owner 외에 대회 운영을 맡은 사람 */
export const leagueAdmins = pgTable(
  'league_admins',
  {
    seasonId: uuid('season_id').notNull().references(() => leagueSeasons.id, { onDelete: 'cascade' }),
    wikiUserId: uuid('wiki_user_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.seasonId, t.wikiUserId] }) })
)

export type LeagueSeason = typeof leagueSeasons.$inferSelect
export type LeagueTeam = typeof leagueTeams.$inferSelect
export type LeaguePlayer = typeof leaguePlayers.$inferSelect
export type LeagueMatch = typeof leagueMatches.$inferSelect
export type LeagueGame = typeof leagueGames.$inferSelect
export type LeagueMarket = typeof leaguePredictionMarkets.$inferSelect
export type LeaguePrediction = typeof leaguePredictions.$inferSelect

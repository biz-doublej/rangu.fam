CREATE TABLE "league_admins" (
	"season_id" uuid NOT NULL,
	"wiki_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "league_admins_season_id_wiki_user_id_pk" PRIMARY KEY("season_id","wiki_user_id")
);
--> statement-breakpoint
CREATE TABLE "league_cheers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"body" text NOT NULL,
	"is_hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_clips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"match_id" uuid,
	"game_id" uuid,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"provider" text NOT NULL,
	"player_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_draft_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"side" text NOT NULL,
	"type" text NOT NULL,
	"order" integer NOT NULL,
	"champion_key" text NOT NULL,
	"player_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"game_no" integer NOT NULL,
	"blue_team_id" uuid NOT NULL,
	"red_team_id" uuid NOT NULL,
	"winner_team_id" uuid,
	"duration_sec" integer,
	"blue_kills" integer DEFAULT 0 NOT NULL,
	"red_kills" integer DEFAULT 0 NOT NULL,
	"blue_gold" integer DEFAULT 0 NOT NULL,
	"red_gold" integer DEFAULT 0 NOT NULL,
	"objectives" jsonb,
	"gold_timeline" jsonb,
	"screenshot_url" text,
	"riot_match_id" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"stage" text DEFAULT 'regular' NOT NULL,
	"round" integer DEFAULT 1 NOT NULL,
	"label" text,
	"blue_team_id" uuid,
	"red_team_id" uuid,
	"best_of" integer DEFAULT 1 NOT NULL,
	"scheduled_at" timestamp with time zone,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"winner_team_id" uuid,
	"score_blue" integer DEFAULT 0 NOT NULL,
	"score_red" integer DEFAULT 0 NOT NULL,
	"stream_url" text,
	"discord_url" text,
	"finalized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_player_stats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"champion_key" text NOT NULL,
	"kills" integer DEFAULT 0 NOT NULL,
	"deaths" integer DEFAULT 0 NOT NULL,
	"assists" integer DEFAULT 0 NOT NULL,
	"cs" integer DEFAULT 0 NOT NULL,
	"gold" integer DEFAULT 0 NOT NULL,
	"damage" integer DEFAULT 0 NOT NULL,
	"vision_score" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"wiki_user_id" uuid,
	"nickname" text NOT NULL,
	"riot_game_name" text,
	"riot_tag_line" text,
	"puuid" text,
	"role" text DEFAULT 'SUB' NOT NULL,
	"is_captain" boolean DEFAULT false NOT NULL,
	"tier_cache" jsonb,
	"tier_cached_at" timestamp with time zone,
	"most_champs" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_pog_awards" (
	"match_id" uuid PRIMARY KEY NOT NULL,
	"player_id" uuid NOT NULL,
	"votes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_pog_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_points_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"reason" text NOT NULL,
	"ref_type" text,
	"ref_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_prediction_markets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"options" jsonb NOT NULL,
	"locks_at" timestamp with time zone,
	"status" text DEFAULT 'open' NOT NULL,
	"result_key" text,
	"void_reason" text,
	"settle_round" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"option_key" text NOT NULL,
	"stake" integer NOT NULL,
	"payout" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"rules" jsonb NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "league_seasons_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "league_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"color" text NOT NULL,
	"color_dark" text NOT NULL,
	"emblem_url" text,
	"motto" text,
	"intro" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "league_admins" ADD CONSTRAINT "league_admins_season_id_league_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."league_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_cheers" ADD CONSTRAINT "league_cheers_season_id_league_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."league_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_cheers" ADD CONSTRAINT "league_cheers_team_id_league_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."league_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_clips" ADD CONSTRAINT "league_clips_season_id_league_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."league_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_clips" ADD CONSTRAINT "league_clips_match_id_league_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."league_matches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_clips" ADD CONSTRAINT "league_clips_game_id_league_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."league_games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_clips" ADD CONSTRAINT "league_clips_player_id_league_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."league_players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_draft_actions" ADD CONSTRAINT "league_draft_actions_game_id_league_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."league_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_games" ADD CONSTRAINT "league_games_match_id_league_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."league_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_matches" ADD CONSTRAINT "league_matches_season_id_league_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."league_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_matches" ADD CONSTRAINT "league_matches_blue_team_id_league_teams_id_fk" FOREIGN KEY ("blue_team_id") REFERENCES "public"."league_teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_matches" ADD CONSTRAINT "league_matches_red_team_id_league_teams_id_fk" FOREIGN KEY ("red_team_id") REFERENCES "public"."league_teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_player_stats" ADD CONSTRAINT "league_player_stats_game_id_league_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."league_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_player_stats" ADD CONSTRAINT "league_player_stats_player_id_league_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."league_players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_players" ADD CONSTRAINT "league_players_season_id_league_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."league_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_players" ADD CONSTRAINT "league_players_team_id_league_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."league_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_pog_awards" ADD CONSTRAINT "league_pog_awards_match_id_league_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."league_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_pog_awards" ADD CONSTRAINT "league_pog_awards_player_id_league_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."league_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_pog_votes" ADD CONSTRAINT "league_pog_votes_match_id_league_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."league_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_pog_votes" ADD CONSTRAINT "league_pog_votes_player_id_league_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."league_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_points_ledger" ADD CONSTRAINT "league_points_ledger_season_id_league_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."league_seasons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_prediction_markets" ADD CONSTRAINT "league_prediction_markets_match_id_league_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."league_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_predictions" ADD CONSTRAINT "league_predictions_market_id_league_prediction_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."league_prediction_markets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_teams" ADD CONSTRAINT "league_teams_season_id_league_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."league_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "league_cheers_season_created_idx" ON "league_cheers" USING btree ("season_id","created_at");--> statement-breakpoint
CREATE INDEX "league_cheers_user_created_idx" ON "league_cheers" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "league_clips_season_created_idx" ON "league_clips" USING btree ("season_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "league_draft_game_order_unique" ON "league_draft_actions" USING btree ("game_id","order");--> statement-breakpoint
CREATE UNIQUE INDEX "league_games_match_no_unique" ON "league_games" USING btree ("match_id","game_no");--> statement-breakpoint
CREATE INDEX "league_matches_season_schedule_idx" ON "league_matches" USING btree ("season_id","scheduled_at");--> statement-breakpoint
CREATE UNIQUE INDEX "league_player_stats_game_player_unique" ON "league_player_stats" USING btree ("game_id","player_id");--> statement-breakpoint
CREATE INDEX "league_players_team_idx" ON "league_players" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "league_pog_votes_match_voter_unique" ON "league_pog_votes" USING btree ("match_id","voter_id");--> statement-breakpoint
CREATE INDEX "league_ledger_season_user_idx" ON "league_points_ledger" USING btree ("season_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "league_ledger_once_unique" ON "league_points_ledger" USING btree ("season_id","user_id","reason","ref_id");--> statement-breakpoint
CREATE INDEX "league_markets_match_idx" ON "league_prediction_markets" USING btree ("match_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "league_predictions_market_user_unique" ON "league_predictions" USING btree ("market_id","user_id");--> statement-breakpoint
CREATE INDEX "league_predictions_user_idx" ON "league_predictions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "league_teams_season_slug_unique" ON "league_teams" USING btree ("season_id","slug");
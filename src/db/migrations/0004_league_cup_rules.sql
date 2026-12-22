ALTER TABLE "league_matches" ADD COLUMN "is_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "league_matches" ADD COLUMN "supervisor" text;--> statement-breakpoint
ALTER TABLE "league_matches" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "league_matches" ADD COLUMN "outcome_note" text;--> statement-breakpoint
ALTER TABLE "league_players" ADD COLUMN "is_member" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "league_players" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "league_players" ADD COLUMN "approval_note" text;--> statement-breakpoint
ALTER TABLE "league_teams" ADD COLUMN "disbanded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "league_teams" ADD COLUMN "approval_note" text;
ALTER TABLE "user_preferences" ADD COLUMN "ai_assist" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "ai_assist_on" timestamp with time zone;
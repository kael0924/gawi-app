ALTER TABLE "user_preferences" ADD COLUMN "hidden_modules" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
-- Everyone who already has an account has been using Gawi: mark them onboarded so only new sign-ups see it.
INSERT INTO "user_preferences" ("user_id", "onboarded_at") SELECT "id", now() FROM "user" ON CONFLICT ("user_id") DO UPDATE SET "onboarded_at" = now() WHERE "user_preferences"."onboarded_at" IS NULL;

CREATE TABLE "note_vaults" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"kdf" text NOT NULL,
	"kdf_params" jsonb NOT NULL,
	"salt" text NOT NULL,
	"wrapped_by_passphrase" text NOT NULL,
	"recovery_salt" text,
	"wrapped_by_recovery" text,
	"key_version" integer DEFAULT 1 NOT NULL,
	"recovery_created_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "locked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "cipher" text;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "iv" text;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "key_version" integer;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "notes_auto_lock" text DEFAULT '5m' NOT NULL;--> statement-breakpoint
ALTER TABLE "note_vaults" ADD CONSTRAINT "note_vaults_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_locked_has_cipher" CHECK ("notes"."locked" = false OR ("notes"."cipher" IS NOT NULL AND "notes"."iv" IS NOT NULL AND "notes"."key_version" IS NOT NULL));
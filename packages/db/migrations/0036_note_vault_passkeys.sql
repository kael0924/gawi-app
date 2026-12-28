CREATE TABLE "note_vault_passkeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"name" text NOT NULL,
	"prf_salt" text NOT NULL,
	"wrapped_by_passkey" text NOT NULL,
	"key_version" integer NOT NULL,
	"transports" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "note_vault_passkeys_credentialId_unique" UNIQUE("credential_id")
);
--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "diary_lock" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "note_vault_passkeys" ADD CONSTRAINT "note_vault_passkeys_user_id_note_vaults_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."note_vaults"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_vault_passkeys_user_idx" ON "note_vault_passkeys" USING btree ("user_id");
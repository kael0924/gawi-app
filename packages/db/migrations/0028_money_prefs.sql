CREATE TABLE "money_prefs" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"totals" text DEFAULT 'separate' NOT NULL,
	"currency" text DEFAULT 'PHP' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "money_prefs" ADD CONSTRAINT "money_prefs_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
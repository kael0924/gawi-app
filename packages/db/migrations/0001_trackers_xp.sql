CREATE TABLE "tracker_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"preset_key" text,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"unit" text DEFAULT '' NOT NULL,
	"aggregation" text NOT NULL,
	"goal_value" double precision,
	"direction" text DEFAULT 'increase' NOT NULL,
	"schedule" text DEFAULT 'daily' NOT NULL,
	"days" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quick_add" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"icon" text DEFAULT 'target' NOT NULL,
	"color" text DEFAULT 'task' NOT NULL,
	"category" text DEFAULT 'custom' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tracker_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tracker_id" uuid NOT NULL,
	"value" double precision NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"local_date" date NOT NULL,
	"note" text,
	"source" text DEFAULT 'manual' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "xp_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"local_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tracker_definitions" ADD CONSTRAINT "tracker_definitions_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracker_definitions" ADD CONSTRAINT "tracker_definitions_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracker_entries" ADD CONSTRAINT "tracker_entries_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracker_entries" ADD CONSTRAINT "tracker_entries_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracker_entries" ADD CONSTRAINT "tracker_entries_tracker_id_tracker_definitions_id_fk" FOREIGN KEY ("tracker_id") REFERENCES "public"."tracker_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tracker_definitions_workspace_idx" ON "tracker_definitions" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "tracker_entries_tracker_date_idx" ON "tracker_entries" USING btree ("tracker_id","local_date");--> statement-breakpoint
CREATE UNIQUE INDEX "xp_events_source_uq" ON "xp_events" USING btree ("user_id","source_type","source_id");--> statement-breakpoint
CREATE INDEX "xp_events_user_date_idx" ON "xp_events" USING btree ("user_id","local_date");
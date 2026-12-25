CREATE TABLE "food_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"source_name" text,
	"brand" text,
	"source" text NOT NULL,
	"source_ref" text,
	"basis" text DEFAULT 'per_100g' NOT NULL,
	"serving_label" text,
	"kcal" double precision NOT NULL,
	"protein" double precision,
	"carbs" double precision,
	"fat" double precision,
	"fiber" double precision,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "food_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"local_date" date NOT NULL,
	"meal" text NOT NULL,
	"food_id" uuid,
	"name" text NOT NULL,
	"source" text NOT NULL,
	"quantity" double precision NOT NULL,
	"unit_label" text NOT NULL,
	"grams" double precision,
	"kcal" double precision NOT NULL,
	"protein" double precision,
	"carbs" double precision,
	"fat" double precision,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "food_portions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"food_id" uuid NOT NULL,
	"label" text NOT NULL,
	"grams" double precision NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_settings" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"calorie_goal" integer,
	"protein_goal" integer,
	"carbs_goal" integer,
	"fat_goal" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_food_id_food_items_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_portions" ADD CONSTRAINT "food_portions_food_id_food_items_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_settings" ADD CONSTRAINT "food_settings_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "food_items_ws_idx" ON "food_items" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "food_items_source_ref_uq" ON "food_items" USING btree ("source","source_ref") WHERE "food_items"."workspace_id" is null and "food_items"."source_ref" is not null;--> statement-breakpoint
CREATE INDEX "food_items_name_idx" ON "food_items" USING gin (to_tsvector('simple', "name"));--> statement-breakpoint
CREATE INDEX "food_logs_ws_date_idx" ON "food_logs" USING btree ("workspace_id","local_date");--> statement-breakpoint
CREATE UNIQUE INDEX "food_portions_food_label_uq" ON "food_portions" USING btree ("food_id","label");
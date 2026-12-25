CREATE TABLE "food_saved_meal_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"saved_meal_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"food_id" uuid,
	"portion_id" uuid,
	"name" text NOT NULL,
	"source" text NOT NULL,
	"quantity" double precision NOT NULL,
	"unit_label" text NOT NULL,
	"grams" double precision,
	"kcal" double precision NOT NULL,
	"protein" double precision,
	"carbs" double precision,
	"fat" double precision
);
--> statement-breakpoint
CREATE TABLE "food_saved_meals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "food_logs" ADD COLUMN "portion_id" uuid;--> statement-breakpoint
ALTER TABLE "food_saved_meal_items" ADD CONSTRAINT "food_saved_meal_items_saved_meal_id_food_saved_meals_id_fk" FOREIGN KEY ("saved_meal_id") REFERENCES "public"."food_saved_meals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_saved_meal_items" ADD CONSTRAINT "food_saved_meal_items_food_id_food_items_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_saved_meal_items" ADD CONSTRAINT "food_saved_meal_items_portion_id_food_portions_id_fk" FOREIGN KEY ("portion_id") REFERENCES "public"."food_portions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_saved_meals" ADD CONSTRAINT "food_saved_meals_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_saved_meals" ADD CONSTRAINT "food_saved_meals_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "food_saved_meals_ws_idx" ON "food_saved_meals" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_portion_id_food_portions_id_fk" FOREIGN KEY ("portion_id") REFERENCES "public"."food_portions"("id") ON DELETE set null ON UPDATE no action;
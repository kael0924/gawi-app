CREATE TABLE "fx_rates" (
	"code" text PRIMARY KEY NOT NULL,
	"php_per_unit" double precision NOT NULL,
	"rate_date" date NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "money_fx_overrides" (
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"php_per_unit" double precision NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "money_fx_overrides_workspace_id_code_pk" PRIMARY KEY("workspace_id","code")
);
--> statement-breakpoint
ALTER TABLE "money_transactions" ADD COLUMN "base_amount" bigint;--> statement-breakpoint
ALTER TABLE "money_transactions" ADD COLUMN "to_amount" bigint;--> statement-breakpoint
ALTER TABLE "money_fx_overrides" ADD CONSTRAINT "money_fx_overrides_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
UPDATE "money_transactions" SET "base_amount" = "amount";

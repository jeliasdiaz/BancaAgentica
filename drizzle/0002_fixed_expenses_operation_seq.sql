ALTER TABLE "accounts" ADD COLUMN "monthly_fixed_expenses" numeric(38, 18) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN "seq" bigserial NOT NULL;

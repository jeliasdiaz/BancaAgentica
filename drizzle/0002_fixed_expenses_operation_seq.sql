ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "monthly_fixed_expenses" numeric(38, 18) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN IF NOT EXISTS "seq" bigserial NOT NULL;

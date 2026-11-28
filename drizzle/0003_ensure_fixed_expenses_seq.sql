-- Production already had accounts.monthly_fixed_expenses (a third migration, recorded at
-- 2026-11-28T04:27:25Z, that is not in this repo). 0002 failed on it ("already exists") and rolled
-- back, so operations.seq was never created. Both columns, safe to repeat.
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "monthly_fixed_expenses" numeric(38, 18) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN IF NOT EXISTS "seq" bigserial NOT NULL;

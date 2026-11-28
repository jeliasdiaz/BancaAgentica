-- 0002 was first applied without operations.seq and later edited under the same timestamp, so
-- databases that already had it never got the column. This re-applies both columns safely.
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "monthly_fixed_expenses" numeric(38, 18) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN IF NOT EXISTS "seq" bigserial NOT NULL;

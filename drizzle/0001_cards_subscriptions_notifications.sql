CREATE TABLE "cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"frozen_reason" text,
	"frozen_by" text,
	"frozen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cards_account_id_unique" UNIQUE("account_id"),
	CONSTRAINT "cards_status_valid" CHECK (status in ('active', 'frozen')),
	CONSTRAINT "cards_frozen_by_valid" CHECK (frozen_by is null or frozen_by in ('agent', 'person'))
);
--> statement-breakpoint
ALTER TABLE "cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"operation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"merchant" text NOT NULL,
	"descriptor" text NOT NULL,
	"amount" numeric(38, 18) NOT NULL,
	"currency" text NOT NULL,
	"day_of_month" integer NOT NULL,
	"remind_days_before" integer DEFAULT 3 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "subscriptions_amount_positive" CHECK ("subscriptions"."amount" > 0),
	CONSTRAINT "subscriptions_day_valid" CHECK ("subscriptions"."day_of_month" between 1 and 31),
	CONSTRAINT "subscriptions_status_valid" CHECK (status in ('active', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operations" DROP CONSTRAINT "operations_initiator_valid";--> statement-breakpoint
ALTER TABLE "operations" DROP CONSTRAINT "operations_kind_valid";--> statement-breakpoint
ALTER TABLE "operations" DROP CONSTRAINT "operations_op_class_valid";--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_operation_id_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."operations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_account_created" ON "notifications" USING btree ("account_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "subscriptions_account" ON "subscriptions" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_initiator_valid" CHECK (initiator in ('agent', 'simulator', 'person', 'merchant'));--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_kind_valid" CHECK (kind in ('conversion', 'payment', 'yield_deposit', 'yield_withdraw', 'mandate_change', 'income', 'card_charge', 'card_freeze', 'card_unfreeze', 'subscription_add', 'subscription_cancel', 'subscription_price_change'));--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_op_class_valid" CHECK (op_class in ('internal', 'outbound', 'inbound', 'mandate', 'card', 'brake'));
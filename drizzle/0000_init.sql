CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"display_name" text NOT NULL,
	"belotag" text NOT NULL,
	"timezone" text DEFAULT 'America/Bogota' NOT NULL,
	"base_currency" text DEFAULT 'COLt' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_belotag_unique" UNIQUE("belotag")
);
--> statement-breakpoint
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"label" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "agent_connections_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "agent_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "balances" (
	"account_id" uuid NOT NULL,
	"currency" text NOT NULL,
	"bucket" text NOT NULL,
	"amount" numeric(38, 18) DEFAULT '0' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "balances_account_id_currency_bucket_pk" PRIMARY KEY("account_id","currency","bucket"),
	CONSTRAINT "balances_amount_non_negative" CHECK ("balances"."amount" >= 0),
	CONSTRAINT "balances_bucket_valid" CHECK (bucket in ('available', 'yield'))
);
--> statement-breakpoint
ALTER TABLE "balances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "heartbeat" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"beat_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "heartbeat" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mandates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"template" text NOT NULL,
	"rules" jsonb NOT NULL,
	"status" text NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "mandates_account_version" UNIQUE("account_id","version"),
	CONSTRAINT "mandates_template_valid" CHECK (template in ('freelancer', 'escudo', 'boveda')),
	CONSTRAINT "mandates_status_valid" CHECK (status in ('active', 'superseded', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "mandates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operation_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"currency" text NOT NULL,
	"bucket" text NOT NULL,
	"delta" numeric(38, 18) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movements_bucket_valid" CHECK (bucket in ('available', 'yield'))
);
--> statement-breakpoint
ALTER TABLE "movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"mandate_id" uuid,
	"mandate_version" integer,
	"initiator" text NOT NULL,
	"agent_connection_id" uuid,
	"kind" text NOT NULL,
	"op_class" text NOT NULL,
	"params" jsonb NOT NULL,
	"agent_reason" text,
	"amount_base" numeric(38, 18),
	"quote" jsonb,
	"verdict" text,
	"verdict_code" text,
	"verdict_detail" jsonb,
	"status" text NOT NULL,
	"approval_expires_at" timestamp with time zone,
	"idempotency_key" text,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"executed_at" timestamp with time zone,
	CONSTRAINT "operations_account_idempotency" UNIQUE("account_id","idempotency_key"),
	CONSTRAINT "operations_initiator_valid" CHECK (initiator in ('agent', 'simulator', 'person')),
	CONSTRAINT "operations_kind_valid" CHECK (kind in ('conversion', 'payment', 'yield_deposit', 'yield_withdraw', 'mandate_change', 'income')),
	CONSTRAINT "operations_op_class_valid" CHECK (op_class in ('internal', 'outbound', 'inbound', 'mandate')),
	CONSTRAINT "operations_verdict_valid" CHECK (verdict is null or verdict in ('auto', 'needs_approval', 'blocked')),
	CONSTRAINT "operations_status_valid" CHECK (status in ('pending_approval', 'executing', 'executed', 'blocked', 'rejected', 'expired', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "operations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"belotag" text NOT NULL,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recipients_account_belotag" UNIQUE("account_id","belotag")
);
--> statement-breakpoint
ALTER TABLE "recipients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_connections" ADD CONSTRAINT "agent_connections_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balances" ADD CONSTRAINT "balances_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_operation_id_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."operations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_mandate_id_mandates_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."mandates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_agent_connection_id_agent_connections_id_fk" FOREIGN KEY ("agent_connection_id") REFERENCES "public"."agent_connections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipients" ADD CONSTRAINT "recipients_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_connections_account" ON "agent_connections" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mandates_one_active_per_account" ON "mandates" USING btree ("account_id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "movements_account_created" ON "movements" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "movements_operation" ON "movements" USING btree ("operation_id");--> statement-breakpoint
CREATE INDEX "operations_account_created" ON "operations" USING btree ("account_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "operations_account_status" ON "operations" USING btree ("account_id","status");--> statement-breakpoint
CREATE INDEX "operations_outbound_executed" ON "operations" USING btree ("account_id","executed_at") WHERE op_class = 'outbound' and status = 'executed';
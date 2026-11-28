import { sql } from "drizzle-orm";
import {
  bigserial,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
// Ruta relativa: drizzle-kit carga este archivo sin los alias de tsconfig.
import { OPERATION_CLASSES, OPERATION_KINDS } from "../domain/engine/rules";

// Modelo de datos de arquitectura.md §4. Montos en numeric(38,18): Drizzle los entrega como string.
// Todas las tablas con RLS activo y sin políticas: solo el servidor se conecta, el navegador no.

const money = (name: string) => numeric(name, { precision: 38, scale: 18 });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const inList = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(", ")})`);

export const BUCKETS = ["available", "yield"] as const;
export const TEMPLATES = ["freelancer", "escudo", "boveda"] as const;
export const MANDATE_STATUSES = ["active", "superseded", "revoked"] as const;
/** merchant: cobros automáticos que inicia un comercio con la tarjeta. */
export const INITIATORS = ["agent", "simulator", "person", "merchant"] as const;
export const KINDS = OPERATION_KINDS;
export const OP_CLASSES = OPERATION_CLASSES;
export const VERDICTS = ["auto", "needs_approval", "blocked"] as const;
export const CARD_STATUSES = ["active", "frozen"] as const;
export const FROZEN_BY = ["agent", "person"] as const;
export const SUBSCRIPTION_STATUSES = ["active", "cancelled"] as const;
export const OP_STATUSES = [
  "pending_approval",
  "executing",
  "executed",
  "blocked",
  "rejected",
  "expired",
  "failed",
] as const;

export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  displayName: text("display_name").notNull(),
  belotag: text("belotag").notNull().unique(),
  timezone: text("timezone").notNull().default("America/Bogota"),
  baseCurrency: text("base_currency").notNull().default("COLt"),
  /** Gastos fijos del mes en moneda base: definen la reserva (regla 7, #44). */
  monthlyFixedExpenses: money("monthly_fixed_expenses").notNull().default("0"),
  createdAt: createdAt(),
}).enableRLS();

export const balances = pgTable(
  "balances",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    currency: text("currency").notNull(),
    bucket: text("bucket", { enum: BUCKETS }).notNull(),
    amount: money("amount").notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.currency, t.bucket] }),
    check("balances_amount_non_negative", sql`${t.amount} >= 0`),
    check("balances_bucket_valid", inList("bucket", BUCKETS)),
  ],
).enableRLS();

export const recipients = pgTable(
  "recipients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    belotag: text("belotag").notNull(),
    displayName: text("display_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("recipients_account_belotag").on(t.accountId, t.belotag)],
).enableRLS();

export const mandates = pgTable(
  "mandates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    template: text("template", { enum: TEMPLATES }).notNull(),
    /** MandateRules, validado con zod antes de guardar. */
    rules: jsonb("rules").notNull(),
    status: text("status", { enum: MANDATE_STATUSES }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    unique("mandates_account_version").on(t.accountId, t.version),
    uniqueIndex("mandates_one_active_per_account")
      .on(t.accountId)
      .where(sql`status = 'active'`),
    check("mandates_template_valid", inList("template", TEMPLATES)),
    check("mandates_status_valid", inList("status", MANDATE_STATUSES)),
  ],
).enableRLS();

export const agentConnections = pgTable(
  "agent_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    /** sha256 del token en hex. El token se muestra una sola vez. */
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("agent_connections_account").on(t.accountId)],
).enableRLS();

export const operations = pgTable(
  "operations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Orden de inserción: desempata operaciones del mismo milisegundo. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    mandateId: uuid("mandate_id").references(() => mandates.id),
    mandateVersion: integer("mandate_version"),
    initiator: text("initiator", { enum: INITIATORS }).notNull(),
    agentConnectionId: uuid("agent_connection_id").references(() => agentConnections.id),
    kind: text("kind", { enum: KINDS }).notNull(),
    opClass: text("op_class", { enum: OP_CLASSES }).notNull(),
    params: jsonb("params").notNull(),
    agentReason: text("agent_reason"),
    amountBase: money("amount_base"),
    quote: jsonb("quote"),
    verdict: text("verdict", { enum: VERDICTS }),
    verdictCode: text("verdict_code"),
    verdictDetail: jsonb("verdict_detail"),
    status: text("status", { enum: OP_STATUSES }).notNull(),
    approvalExpiresAt: timestamp("approval_expires_at", { withTimezone: true }),
    idempotencyKey: text("idempotency_key"),
    result: jsonb("result"),
    createdAt: createdAt(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    executedAt: timestamp("executed_at", { withTimezone: true }),
  },
  (t) => [
    // Un reintento con la misma clave devuelve la misma operación (por cuenta).
    unique("operations_account_idempotency").on(t.accountId, t.idempotencyKey),
    index("operations_account_created").on(t.accountId, t.createdAt.desc()),
    index("operations_account_status").on(t.accountId, t.status),
    // Sumas de salidas ejecutadas por día y mes.
    index("operations_outbound_executed")
      .on(t.accountId, t.executedAt)
      .where(sql`op_class = 'outbound' and status = 'executed'`),
    check("operations_initiator_valid", inList("initiator", INITIATORS)),
    check("operations_kind_valid", inList("kind", KINDS)),
    check("operations_op_class_valid", inList("op_class", OP_CLASSES)),
    check("operations_verdict_valid", sql`verdict is null or ${inList("verdict", VERDICTS)}`),
    check("operations_status_valid", inList("status", OP_STATUSES)),
  ],
).enableRLS();

export const movements = pgTable(
  "movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    operationId: uuid("operation_id")
      .notNull()
      .references(() => operations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    currency: text("currency").notNull(),
    bucket: text("bucket", { enum: BUCKETS }).notNull(),
    delta: money("delta").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("movements_account_created").on(t.accountId, t.createdAt),
    index("movements_operation").on(t.operationId),
    check("movements_bucket_valid", inList("bucket", BUCKETS)),
  ],
).enableRLS();

/** Tarjeta simulada: una por cuenta. Congelar lo puede el agente; descongelar, solo la persona. */
export const cards = pgTable(
  "cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .unique()
      .references(() => accounts.id, { onDelete: "cascade" }),
    status: text("status", { enum: CARD_STATUSES }).notNull().default("active"),
    frozenReason: text("frozen_reason"),
    frozenBy: text("frozen_by", { enum: FROZEN_BY }),
    frozenAt: timestamp("frozen_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  () => [
    check("cards_status_valid", inList("status", CARD_STATUSES)),
    check("cards_frozen_by_valid", sql`frozen_by is null or ${inList("frozen_by", FROZEN_BY)}`),
  ],
).enableRLS();

/** Suscripciones registradas (primer extra): el motor compara cada cobro automático contra esto. */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    merchant: text("merchant").notNull(),
    descriptor: text("descriptor").notNull(),
    amount: money("amount").notNull(),
    currency: text("currency").notNull(),
    dayOfMonth: integer("day_of_month").notNull(),
    remindDaysBefore: integer("remind_days_before").notNull().default(3),
    status: text("status", { enum: SUBSCRIPTION_STATUSES }).notNull().default("active"),
    createdAt: createdAt(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [
    index("subscriptions_account").on(t.accountId),
    check("subscriptions_amount_positive", sql`${t.amount} > 0`),
    check("subscriptions_day_valid", sql`${t.dayOfMonth} between 1 and 31`),
    check("subscriptions_status_valid", inList("status", SUBSCRIPTION_STATUSES)),
  ],
).enableRLS();

/** Avisos en la app: recordatorios, cobros rechazados, solicitudes. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [index("notifications_account_created").on(t.accountId, t.createdAt.desc())],
).enableRLS();

/** Una fila que el cron diario actualiza para que Supabase no pause el proyecto. */
export const heartbeat = pgTable("heartbeat", {
  id: integer("id").primaryKey().default(1),
  beatAt: timestamp("beat_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

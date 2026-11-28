// Postgres implementation of the contract (src/services/contracts.ts), issue #9.
// Same decisions as the fake: both run the real engine and the helpers in ./common. What changes is
// where the state lives: in the database, so every Vercel instance sees the same account.
//
// Money rules (CLAUDE.md, "Dinero en la base"):
// - Everything that writes runs in one transaction with the account row locked (SELECT … FOR UPDATE):
//   two proposals on the same account are evaluated one after the other, never against the same
//   budget at the same time.
// - The idempotency key is checked under that lock, and the unique (account_id, idempotency_key)
//   constraint backs it: the same key never executes twice.
// - Balances carry CHECK (amount >= 0): if the engine ever let an overdraft through, the transaction
//   fails and nothing is written.
// - Every balance change also leaves a row in `movements`, tied to its operation.
//
// This file does not import "server-only" nor the connection (src/db/client.ts): it takes the
// database as a parameter, so tests run it over PGlite. src/services/index.ts wires the real one.
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { evaluateCardCharge, type CardCharge } from "@/domain/engine/card";
import { evaluate, normalizeBelotag } from "@/domain/engine/evaluate";
import {
  classOf,
  type Balance,
  type Bucket,
  type Mandate,
  type MandateRules,
  type TemplateId,
  type VerdictCode,
} from "@/domain/engine/rules";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { isPositiveAmount, toAmount } from "@/domain/money";
import { buildQuote, toBase, type Quote } from "@/domain/quote";
import { localMonthRange } from "@/domain/time";
import {
  APPROVAL_TTL_MS,
  DEMO_ACCOUNT_ID,
  RECENT_ACTIVITY,
  SNAPSHOT_SOURCE,
  buildContext,
  effectsOf,
  hashToken,
  iso,
  newToken,
  paramsOf,
  recordOf,
  resultOf,
  seedData,
  statusOf,
  toEngineProposal,
  verdictFields,
  type PriceSource,
  type SeedData,
  type StoredOperation,
} from "./common";
import {
  ServiceError,
  type AccountOverview,
  type AccountView,
  type AgentConnectionView,
  type CardView,
  type Initiator,
  type MandateView,
  type OperationRecord,
  type OperationResult,
  type OperationStatus,
  type ProposalInput,
  type ProposeInput,
  type RecipientView,
  type Services,
} from "./contracts";

const { accounts, agentConnections, balances, cards, mandates, movements, notifications, operations, recipients, subscriptions } =
  schema;

/** Any Drizzle Postgres database or transaction over our schema (postgres-js in the app, PGlite in tests). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDb = PgDatabase<PgQueryResultHKT, typeof schema, any>;

/**
 * The shared demo account ("demo" for the interface, the session and the MCP) lives in a fixed row.
 * accounts.id is a uuid, so the public id "demo" maps to this one and back.
 */
export const DEMO_DB_ID = "00000000-0000-4000-8000-00000000de30";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DbOptions = {
  db: AnyDb;
  /** Injectable clock, for tests. Every timestamp is written from it, never from the database's now(). */
  now?: () => Date;
  /** Prices. Default: the snapshot, so tests never touch the network. */
  prices?: PriceSource;
};

type AccountRow = typeof accounts.$inferSelect;
type OperationRow = typeof operations.$inferSelect;
type MandateRow = typeof mandates.$inferSelect;
type Ctx = { account: AccountView; templateOf: (version: number | null) => TemplateId | null };

export function createDbServices(options: DbOptions): Services {
  const db = options.db;
  const clock = options.now ?? (() => new Date());
  const priceSource = options.prices ?? SNAPSHOT_SOURCE;

  // ── Ids ──────────────────────────────────────────────────────────────────

  function toDbId(accountId: string): string {
    if (accountId === DEMO_ACCOUNT_ID) return DEMO_DB_ID;
    if (!UUID_RE.test(accountId)) throw new ServiceError("not_found", `No existe la cuenta ${accountId}.`);
    return accountId.toLowerCase();
  }

  function toPublicId(dbId: string): string {
    return dbId === DEMO_DB_ID ? DEMO_ACCOUNT_ID : dbId;
  }

  // ── The shared demo account: created on first use, once per database ────

  let demoReady: Promise<void> | null = null;
  function ensureDemo(dbId: string): Promise<void> {
    if (dbId !== DEMO_DB_ID) return Promise.resolve();
    demoReady ??= db
      .transaction(async (tx) => {
        const data = seedData(DEMO_ACCOUNT_ID, "freelancer", clock());
        // ON CONFLICT DO NOTHING: two instances starting at once create it only once.
        const inserted = await tx
          .insert(accounts)
          .values({ id: DEMO_DB_ID, ...data.account })
          .onConflictDoNothing()
          .returning({ id: accounts.id });
        if (inserted.length) await seedRest(tx, DEMO_DB_ID, data, clock());
      })
      .catch((error) => {
        demoReady = null;
        throw error;
      });
    return demoReady;
  }

  // ── Reading ──────────────────────────────────────────────────────────────

  async function accountRow(q: AnyDb, dbId: string, lock = false): Promise<AccountRow> {
    const query = q.select().from(accounts).where(eq(accounts.id, dbId));
    const [row] = lock ? await query.for("update") : await query;
    if (!row) throw new ServiceError("not_found", `No existe la cuenta ${toPublicId(dbId)}.`);
    return row;
  }

  /** For reads: the account (seeding the demo one if needed), with expired approvals already marked. */
  async function readable(accountId: string, at = clock()): Promise<{ dbId: string; row: AccountRow }> {
    const dbId = toDbId(accountId);
    await ensureDemo(dbId);
    const row = await accountRow(db, dbId);
    await expireDue(db, dbId, at);
    return { dbId, row };
  }

  /** For writes: one transaction with the account row locked until it commits. */
  async function locked<T>(accountId: string, fn: (tx: AnyDb, row: AccountRow, dbId: string) => Promise<T>): Promise<T> {
    const dbId = toDbId(accountId);
    await ensureDemo(dbId);
    return db.transaction(async (tx) => fn(tx, await accountRow(tx, dbId, true), dbId));
  }

  async function expireDue(q: AnyDb, dbId: string, at: Date) {
    await q
      .update(operations)
      .set({ status: "expired", decidedAt: sql`${operations.approvalExpiresAt}` })
      .where(
        and(
          eq(operations.accountId, dbId),
          eq(operations.status, "pending_approval"),
          lt(operations.approvalExpiresAt, at),
        ),
      );
  }

  async function balanceList(q: AnyDb, dbId: string): Promise<Balance[]> {
    const rows = await q
      .select()
      .from(balances)
      .where(eq(balances.accountId, dbId))
      .orderBy(asc(balances.bucket), asc(balances.currency));
    return rows.map((r) => ({ currency: r.currency, bucket: r.bucket as Bucket, amount: toAmount(r.amount) }));
  }

  async function recipientList(q: AnyDb, dbId: string): Promise<RecipientView[]> {
    const rows = await q
      .select()
      .from(recipients)
      .where(eq(recipients.accountId, dbId))
      .orderBy(asc(recipients.createdAt), asc(recipients.belotag));
    return rows.map((r) => ({ belotag: r.belotag, displayName: r.displayName }));
  }

  /** Every version, oldest first. The last one is the current mandate (active or revoked). */
  async function mandateList(q: AnyDb, dbId: string): Promise<MandateRow[]> {
    const rows = await q.select().from(mandates).where(eq(mandates.accountId, dbId)).orderBy(asc(mandates.version));
    if (!rows.length) throw new Error(`La cuenta ${toPublicId(dbId)} no tiene mandato.`);
    return rows;
  }

  async function cardOf(q: AnyDb, dbId: string): Promise<CardView> {
    const [row] = await q.select().from(cards).where(eq(cards.accountId, dbId));
    if (!row) return { status: "active", frozenReason: null, frozenBy: null, frozenAt: null };
    return {
      status: row.status,
      frozenReason: row.frozenReason,
      frozenBy: row.frozenBy,
      frozenAt: row.frozenAt ? iso(row.frozenAt) : null,
    };
  }

  /** Executed outbound operations of the account's current local month (enough for day and month limits). */
  async function outboundThisMonth(q: AnyDb, dbId: string, timezone: string, at: Date) {
    const month = localMonthRange(at, timezone);
    const rows = await q
      .select({ params: operations.params, amountBase: operations.amountBase, executedAt: operations.executedAt })
      .from(operations)
      .where(
        and(
          eq(operations.accountId, dbId),
          eq(operations.opClass, "outbound"),
          eq(operations.status, "executed"),
          gte(operations.executedAt, month.start),
        ),
      );
    return rows.map((r) => ({
      params: r.params as Record<string, unknown>,
      amountBase: r.amountBase === null ? null : toAmount(r.amountBase),
      executedAt: r.executedAt ? iso(r.executedAt) : null,
    }));
  }

  async function engineInputs(q: AnyDb, dbId: string, row: AccountRow, at: Date, quote?: Quote) {
    const account = accountView(row);
    const [balanceRows, recipientRows, mandateRows, outbound] = await sequential([
      () => balanceList(q, dbId),
      () => recipientList(q, dbId),
      () => mandateList(q, dbId),
      () => outboundThisMonth(q, dbId, account.timezone, at),
    ] as const);
    const current = mandateRows[mandateRows.length - 1];
    return {
      mandateRows,
      current,
      mandate: engineMandate(current),
      context: buildContext({ account, recipients: recipientRows, balances: balanceRows, outbound, at, quote }),
    };
  }

  function ctxOf(row: AccountRow, mandateRows: MandateRow[]): Ctx {
    return {
      account: accountView(row),
      templateOf: (version) => (mandateRows.find((m) => m.version === version)?.template as TemplateId | undefined) ?? null,
    };
  }

  async function operationRow(q: AnyDb, dbId: string, operationId: string): Promise<OperationRow | null> {
    if (!UUID_RE.test(operationId)) return null;
    const [row] = await q
      .select()
      .from(operations)
      .where(and(eq(operations.accountId, dbId), eq(operations.id, operationId)));
    return row ?? null;
  }

  async function mandateView(q: AnyDb, dbId: string): Promise<MandateView> {
    const [mandateRows, recipientRows] = await sequential([
      () => mandateList(q, dbId),
      () => recipientList(q, dbId),
    ] as const);
    const m = mandateRows[mandateRows.length - 1];
    const rules = m.rules as MandateRules;
    return {
      id: m.id,
      version: m.version,
      template: m.template as TemplateId,
      status: m.status,
      rules,
      expiresAt: rules.expires_at,
      recipients: recipientRows,
    };
  }

  // ── Writing ──────────────────────────────────────────────────────────────

  async function insertOperation(tx: AnyDb, dbId: string, op: StoredOperation, mandateId: string | null) {
    await tx.insert(operations).values({ ...toRow(op), id: op.id, accountId: dbId, mandateId });
  }

  async function updateOperation(tx: AnyDb, op: StoredOperation) {
    await tx.update(operations).set(toRow(op)).where(eq(operations.id, op.id));
  }

  /** Adds each signed change to its balance and records it in `movements`. The CHECK stops overdrafts. */
  async function applyMoves(tx: AnyDb, dbId: string, operationId: string, moves: ReturnType<typeof effectsOf>["moves"], at: Date) {
    for (const m of moves) {
      // UPDATE first, not INSERT … ON CONFLICT: Postgres checks the CHECK on the row it would insert
      // (the bare negative delta) before resolving the conflict. A missing balance is inserted as is,
      // so a debit against nothing fails the CHECK, as it should.
      const updated = await tx
        .update(balances)
        .set({ amount: sql`${balances.amount} + ${m.delta}::numeric`, updatedAt: at })
        .where(and(eq(balances.accountId, dbId), eq(balances.currency, m.currency), eq(balances.bucket, m.bucket)))
        .returning({ amount: balances.amount });
      if (!updated.length) {
        await tx
          .insert(balances)
          .values({ accountId: dbId, currency: m.currency, bucket: m.bucket, amount: m.delta, updatedAt: at });
      }
      await tx
        .insert(movements)
        .values({ operationId, accountId: dbId, currency: m.currency, bucket: m.bucket, delta: m.delta, createdAt: at });
    }
  }

  /**
   * Executes a decided proposal: marks it executed, writes it (insert or update) and applies its
   * effects. A mandate change writes the new version, signed by the person's approval.
   */
  async function execute(
    tx: AnyDb,
    dbId: string,
    op: StoredOperation,
    current: MandateRow,
    at: Date,
    write: "insert" | "update",
    extraResult: Record<string, unknown> = {},
  ) {
    const { moves, result } = effectsOf(op);
    op.result = { ...result, ...extraResult };
    if (op.kind === "mandate_change") op.result = { newVersion: current.version + 1, ...extraResult };
    op.status = "executed";
    op.executedAt = iso(at);
    op.decidedAt ??= iso(at);

    if (write === "insert") await insertOperation(tx, dbId, op, current.id);
    else await updateOperation(tx, op);
    await applyMoves(tx, dbId, op.id, moves, at);

    if (op.kind === "mandate_change") {
      await newMandateVersion(tx, dbId, current, current.template as TemplateId, op.params.rules as MandateRules, at);
    }
  }

  async function newMandateVersion(tx: AnyDb, dbId: string, current: MandateRow, template: TemplateId, rules: MandateRules, at: Date) {
    // One active mandate per account (unique partial index): supersede first, then insert.
    if (current.status === "active") {
      await tx.update(mandates).set({ status: "superseded" }).where(eq(mandates.id, current.id));
    }
    await tx.insert(mandates).values({
      accountId: dbId,
      version: current.version + 1,
      template,
      rules,
      status: "active",
      expiresAt: rules.expires_at ? new Date(rules.expires_at) : null,
      createdAt: at,
    });
  }

  function newOperation(
    dbId: string,
    mandateVersion: number,
    fields: Partial<StoredOperation> & Pick<StoredOperation, "kind" | "initiator" | "params" | "status">,
    at: Date,
  ): StoredOperation {
    return {
      id: randomUUID(),
      accountId: toPublicId(dbId),
      mandateVersion,
      agentConnectionId: null,
      opClass: classOf(fields.kind),
      agentReason: null,
      amountBase: null,
      quote: null,
      verdict: null,
      verdictCode: null,
      verdictDetail: null,
      approvalExpiresAt: null,
      idempotencyKey: null,
      result: null,
      createdAt: iso(at),
      decidedAt: null,
      executedAt: null,
      ...fields,
    };
  }

  /** A brake, income or card charge: recorded already decided, outside the mandate engine's proposals. */
  async function recordDirect(
    tx: AnyDb,
    dbId: string,
    row: AccountRow,
    fields: Parameters<typeof newOperation>[2],
    at: Date,
  ): Promise<OperationResult> {
    const mandateRows = await mandateList(tx, dbId);
    const current = mandateRows[mandateRows.length - 1];
    const op = newOperation(dbId, current.version, fields, at);
    await insertOperation(tx, dbId, op, current.id);
    return resultOf(op, ctxOf(row, mandateRows));
  }

  /** Writes the starting state of a demo account (everything but the account row). */
  async function seedRest(tx: AnyDb, dbId: string, data: SeedData, at: Date) {
    await tx.insert(balances).values(data.balances.map((b) => ({ accountId: dbId, ...b, updatedAt: at })));
    await tx.insert(recipients).values(data.recipients.map((r) => ({ accountId: dbId, ...r, createdAt: at })));
    await tx.insert(mandates).values({
      accountId: dbId,
      version: 1,
      template: data.template,
      rules: data.rules,
      status: "active",
      expiresAt: data.rules.expires_at ? new Date(data.rules.expires_at) : null,
      createdAt: at,
    });
    await tx.insert(cards).values({ accountId: dbId, status: "active", createdAt: at });
  }

  // ── The contract ─────────────────────────────────────────────────────────

  const services: Services = {
    async getAccountOverview(accountId): Promise<AccountOverview> {
      const { dbId, row } = await readable(accountId);
      const [balanceRows, card, mandate, mandateRows, pending, recent] = await sequential([
        () => balanceList(db, dbId),
        () => cardOf(db, dbId),
        () => mandateView(db, dbId),
        () => mandateList(db, dbId),
        () =>
          db
            .select()
            .from(operations)
            .where(and(eq(operations.accountId, dbId), eq(operations.status, "pending_approval")))
            .orderBy(desc(operations.seq)),
        () => db.select().from(operations).where(eq(operations.accountId, dbId)).orderBy(desc(operations.seq)).limit(RECENT_ACTIVITY),
      ] as const);
      const ctx = ctxOf(row, mandateRows);
      return {
        account: ctx.account,
        balances: balanceRows,
        card,
        mandate,
        pendingApprovals: pending.map((r) => recordOf(fromRow(r, dbId), ctx)),
        recentActivity: recent.map((r) => recordOf(fromRow(r, dbId), ctx)),
      };
    },

    async getMandate(accountId) {
      const dbId = toDbId(accountId);
      await ensureDemo(dbId);
      await accountRow(db, dbId);
      return mandateView(db, dbId);
    },

    async listOperations(accountId, filter = {}): Promise<OperationRecord[]> {
      const { dbId, row } = await readable(accountId);
      const where = filter.status
        ? and(eq(operations.accountId, dbId), eq(operations.status, filter.status))
        : eq(operations.accountId, dbId);
      const rows = await db
        .select()
        .from(operations)
        .where(where)
        .orderBy(desc(operations.seq))
        .limit(filter.limit ?? 50);
      const ctx = ctxOf(row, await mandateList(db, dbId));
      return rows.map((r) => recordOf(fromRow(r, dbId), ctx));
    },

    async getOperation(accountId, operationId) {
      const { dbId, row } = await readable(accountId);
      const op = await operationRow(db, dbId, operationId);
      if (!op) return null;
      return recordOf(fromRow(op, dbId), ctxOf(row, await mandateList(db, dbId)));
    },

    async getQuote(accountId, from, to, amount) {
      const dbId = toDbId(accountId);
      await ensureDemo(dbId);
      await accountRow(db, dbId);
      if (!isPositiveAmount(amount)) {
        throw new ServiceError("invalid_input", "El monto debe ser un decimal mayor que cero.");
      }
      const prices = await priceSource.getPrices();
      return buildQuote(prices.book, from, to, amount, prices);
    },

    async proposeOperation(accountId, input: ProposeInput) {
      // Prices before the lock: the network never runs while the account is locked.
      const prices = await priceSource.getPrices();
      return locked(accountId, async (tx, row, dbId) => {
        const at = clock();
        await expireDue(tx, dbId, at);
        if (!input.reason?.trim()) {
          throw new ServiceError("invalid_input", "Toda propuesta necesita un motivo (reason).");
        }
        if (input.idempotencyKey) {
          const [existing] = await tx
            .select()
            .from(operations)
            .where(and(eq(operations.accountId, dbId), eq(operations.idempotencyKey, input.idempotencyKey)));
          if (existing) return resultOf(fromRow(existing, dbId), ctxOf(row, await mandateList(tx, dbId)));
        }

        const { proposal, quote } = toEngineProposal(row.baseCurrency, input.proposal, prices);
        const { current, mandate, context } = await engineInputs(tx, dbId, row, at, quote);
        const evaluation = evaluate({ proposal, mandate, context, mode: "propose" });
        const status = statusOf(evaluation);

        const op = newOperation(
          dbId,
          current.version,
          {
            kind: input.proposal.kind,
            initiator: input.initiator,
            agentConnectionId: input.agentConnectionId ?? null,
            params: paramsOf(input.proposal),
            agentReason: input.reason.trim(),
            amountBase: "amountBase" in proposal ? proposal.amountBase : null,
            quote: quote ?? null,
            status,
            approvalExpiresAt: status === "pending_approval" ? iso(new Date(at.getTime() + APPROVAL_TTL_MS)) : null,
            idempotencyKey: input.idempotencyKey ?? null,
            decidedAt: status === "pending_approval" ? null : iso(at),
            ...verdictFields(evaluation),
          },
          at,
        );
        if (status === "executed") await execute(tx, dbId, op, current, at, "insert");
        else await insertOperation(tx, dbId, op, current.id);
        return resultOf(op, ctxOf(row, await mandateList(tx, dbId)));
      });
    },

    async approveOperation(accountId, operationId) {
      const prices = await priceSource.getPrices();
      return locked(accountId, async (tx, row, dbId) => {
        const at = clock();
        await expireDue(tx, dbId, at);
        const stored = await operationRow(tx, dbId, operationId);
        if (!stored) throw new ServiceError("not_found", `No existe la operación ${operationId}.`);
        const op = fromRow(stored, dbId);
        if (op.status !== "pending_approval") return resultOf(op, ctxOf(row, await mandateList(tx, dbId)));

        // Prices may have moved since the proposal: the hard rules (spread_max included) run again with a
        // fresh quote. The tolerance against the approved price is issue #11.
        const input = { kind: op.kind, ...op.params } as ProposalInput;
        const { proposal, quote } = toEngineProposal(row.baseCurrency, input, prices);
        const { current, mandate, context } = await engineInputs(tx, dbId, row, at, quote);
        const evaluation = evaluate({ proposal, mandate, context, mode: "approved" });
        op.decidedAt = iso(at);
        if (evaluation.verdict === "blocked") {
          op.status = "blocked";
          Object.assign(op, verdictFields(evaluation));
          await updateOperation(tx, op);
        } else {
          if (quote) op.quote = quote;
          await execute(tx, dbId, op, current, at, "update", { approvedByPerson: true });
        }
        return resultOf(op, ctxOf(row, await mandateList(tx, dbId)));
      });
    },

    async rejectOperation(accountId, operationId) {
      return locked(accountId, async (tx, row, dbId) => {
        const at = clock();
        await expireDue(tx, dbId, at);
        const stored = await operationRow(tx, dbId, operationId);
        if (!stored) throw new ServiceError("not_found", `No existe la operación ${operationId}.`);
        const op = fromRow(stored, dbId);
        if (op.status === "pending_approval") {
          op.status = "rejected";
          op.decidedAt = iso(at);
          await updateOperation(tx, op);
        }
        return resultOf(op, ctxOf(row, await mandateList(tx, dbId)));
      });
    },

    async freezeCard(accountId, { by, reason, agentConnectionId }) {
      return locked(accountId, async (tx, row, dbId) => {
        const at = clock();
        const alreadyFrozen = (await cardOf(tx, dbId)).status === "frozen";
        if (!alreadyFrozen) {
          await tx
            .update(cards)
            .set({ status: "frozen", frozenReason: reason, frozenBy: by, frozenAt: at })
            .where(eq(cards.accountId, dbId));
        }
        return recordDirect(
          tx,
          dbId,
          row,
          {
            kind: "card_freeze",
            initiator: by,
            agentConnectionId: agentConnectionId ?? null,
            params: { reason },
            agentReason: by === "agent" ? reason : null,
            status: "executed",
            decidedAt: iso(at),
            executedAt: iso(at),
            result: { alreadyFrozen },
          },
          at,
        );
      });
    },

    async unfreezeCard(accountId) {
      return locked(accountId, async (tx, row, dbId) => {
        const at = clock();
        const alreadyActive = (await cardOf(tx, dbId)).status === "active";
        await tx
          .update(cards)
          .set({ status: "active", frozenReason: null, frozenBy: null, frozenAt: null })
          .where(eq(cards.accountId, dbId));
        return recordDirect(
          tx,
          dbId,
          row,
          {
            kind: "card_unfreeze",
            initiator: "person",
            params: {},
            status: "executed",
            decidedAt: iso(at),
            executedAt: iso(at),
            result: { alreadyActive },
          },
          at,
        );
      });
    },

    async setTemplate(accountId, template) {
      return locked(accountId, async (tx, _row, dbId) => {
        const at = clock();
        const mandateRows = await mandateList(tx, dbId);
        const current = mandateRows[mandateRows.length - 1];
        await newMandateVersion(tx, dbId, current, template, rulesFromTemplate(template, at), at);
        return mandateView(tx, dbId);
      });
    },

    async revokeMandate(accountId) {
      return locked(accountId, async (tx, _row, dbId) => {
        const at = clock();
        const mandateRows = await mandateList(tx, dbId);
        const current = mandateRows[mandateRows.length - 1];
        await tx.update(mandates).set({ status: "revoked", revokedAt: at }).where(eq(mandates.id, current.id));
        await tx
          .update(operations)
          .set({ status: "rejected", decidedAt: at, result: { reason: "mandate_revoked" } })
          .where(and(eq(operations.accountId, dbId), eq(operations.status, "pending_approval")));
        return mandateView(tx, dbId);
      });
    },

    async addRecipient(accountId, recipient) {
      const belotag = normalizeBelotag(recipient.belotag);
      if (!belotag) {
        toDbId(accountId);
        throw new ServiceError("invalid_input", "El belotag no puede estar vacío.");
      }
      return locked(accountId, async (tx, _row, dbId) => {
        await tx
          .insert(recipients)
          .values({ accountId: dbId, belotag, displayName: recipient.displayName, createdAt: clock() })
          .onConflictDoUpdate({
            target: [recipients.accountId, recipients.belotag],
            set: { displayName: recipient.displayName },
          });
        return mandateView(tx, dbId);
      });
    },

    async removeRecipient(accountId, belotag) {
      return locked(accountId, async (tx, _row, dbId) => {
        await tx
          .delete(recipients)
          .where(and(eq(recipients.accountId, dbId), eq(recipients.belotag, normalizeBelotag(belotag))));
        return mandateView(tx, dbId);
      });
    },

    async recordIncome(accountId, { currency, amount, from }) {
      const { book } = await priceSource.getPrices();
      return locked(accountId, async (tx, row, dbId) => {
        const at = clock();
        if (!isPositiveAmount(amount)) {
          throw new ServiceError("invalid_input", "El monto debe ser un decimal mayor que cero.");
        }
        const result = await recordDirect(
          tx,
          dbId,
          row,
          {
            kind: "income",
            initiator: "simulator",
            params: { from, currency, amount },
            amountBase: toBase(book, amount, currency, row.baseCurrency),
            status: "executed",
            decidedAt: iso(at),
            executedAt: iso(at),
            result: { received: amount, currency },
          },
          at,
        );
        await applyMoves(tx, dbId, result.operationId, [{ currency, bucket: "available", delta: amount }], at);
        return result;
      });
    },

    async cardCharge(accountId, charge: CardCharge) {
      const { book } = await priceSource.getPrices();
      return locked(accountId, async (tx, row, dbId) => {
        const at = clock();
        const evaluation = evaluateCardCharge({
          charge,
          card: { status: (await cardOf(tx, dbId)).status },
          subscriptions: [],
          balances: await balanceList(tx, dbId),
        });
        const initiator: Initiator = charge.recurring ? "merchant" : "person";
        const approved = evaluation.verdict === "auto";
        const result = await recordDirect(
          tx,
          dbId,
          row,
          {
            kind: "card_charge",
            initiator,
            params: { ...charge },
            amountBase: isPositiveAmount(charge.amount) ? toBase(book, charge.amount, charge.currency, row.baseCurrency) : null,
            status: approved ? "executed" : "blocked",
            decidedAt: iso(at),
            executedAt: approved ? iso(at) : null,
            result: approved ? { charged: charge.amount, currency: charge.currency, merchant: charge.merchant } : null,
            ...verdictFields(evaluation),
          },
          at,
        );
        if (approved) {
          await applyMoves(tx, dbId, result.operationId, [{ currency: charge.currency, bucket: "available", delta: `-${charge.amount}` }], at);
        }
        return result;
      });
    },

    async createDemoAccount(input = {}) {
      const dbId = randomUUID();
      const at = clock();
      const data = seedData(dbId, input.template ?? "freelancer", at);
      await db.transaction(async (tx) => {
        await tx.insert(accounts).values({ id: dbId, ...data.account, createdAt: at });
        await seedRest(tx, dbId, data, at);
      });
      return { accountId: dbId };
    },

    async resetDemoAccount(accountId) {
      await locked(accountId, async (tx, _row, dbId) => {
        const at = clock();
        const mandateRows = await mandateList(tx, dbId);
        const template = mandateRows[mandateRows.length - 1].template as TemplateId;
        const data = seedData(toPublicId(dbId), template, at);
        // Operations first (movements go with them): they reference mandates. Agents stay connected.
        await tx.delete(notifications).where(eq(notifications.accountId, dbId));
        await tx.delete(operations).where(eq(operations.accountId, dbId));
        await tx.delete(subscriptions).where(eq(subscriptions.accountId, dbId));
        await tx.delete(mandates).where(eq(mandates.accountId, dbId));
        await tx.delete(recipients).where(eq(recipients.accountId, dbId));
        await tx.delete(balances).where(eq(balances.accountId, dbId));
        await tx.delete(cards).where(eq(cards.accountId, dbId));
        await tx
          .update(accounts)
          .set({
            displayName: data.account.displayName,
            timezone: data.account.timezone,
            baseCurrency: data.account.baseCurrency,
            monthlyFixedExpenses: data.account.monthlyFixedExpenses,
          })
          .where(eq(accounts.id, dbId));
        await seedRest(tx, dbId, data, at);
      });
    },

    async createAgentConnection(accountId, label) {
      const dbId = toDbId(accountId);
      await ensureDemo(dbId);
      await accountRow(db, dbId);
      const token = newToken();
      const [row] = await db
        .insert(agentConnections)
        .values({ accountId: dbId, label, tokenHash: hashToken(token), createdAt: clock() })
        .returning();
      return { connection: connectionView(row), token };
    },

    async listAgentConnections(accountId) {
      const dbId = toDbId(accountId);
      await ensureDemo(dbId);
      await accountRow(db, dbId);
      const rows = await db
        .select()
        .from(agentConnections)
        .where(eq(agentConnections.accountId, dbId))
        .orderBy(asc(agentConnections.createdAt));
      return rows.map(connectionView);
    },

    async revokeAgentConnection(accountId, connectionId) {
      const dbId = toDbId(accountId);
      const notFound = new ServiceError("not_found", `No existe la conexión ${connectionId}.`);
      if (!UUID_RE.test(connectionId)) throw notFound;
      const [row] = await db
        .select()
        .from(agentConnections)
        .where(and(eq(agentConnections.id, connectionId), eq(agentConnections.accountId, dbId)));
      if (!row) throw notFound;
      if (!row.revokedAt) {
        await db.update(agentConnections).set({ revokedAt: clock() }).where(eq(agentConnections.id, connectionId));
      }
    },

    async resolveToken(token) {
      const [row] = await db
        .update(agentConnections)
        .set({ lastUsedAt: clock() })
        .where(and(eq(agentConnections.tokenHash, hashToken(token)), isNull(agentConnections.revokedAt)))
        .returning({ accountId: agentConnections.accountId, connectionId: agentConnections.id });
      return row ? { accountId: toPublicId(row.accountId), connectionId: row.connectionId } : null;
    },
  };

  return services;
}

// ── Row mapping ────────────────────────────────────────────────────────────

function accountView(row: AccountRow): AccountView {
  return {
    id: row.id === DEMO_DB_ID ? DEMO_ACCOUNT_ID : row.id,
    displayName: row.displayName,
    belotag: row.belotag,
    timezone: row.timezone,
    baseCurrency: row.baseCurrency,
    monthlyFixedExpenses: toAmount(row.monthlyFixedExpenses),
  };
}

function engineMandate(row: MandateRow): Mandate {
  return { id: row.id, version: row.version, template: row.template as TemplateId, status: row.status, rules: row.rules as MandateRules };
}

function fromRow(r: OperationRow, dbId: string): StoredOperation {
  return {
    id: r.id,
    accountId: dbId === DEMO_DB_ID ? DEMO_ACCOUNT_ID : dbId,
    mandateVersion: r.mandateVersion,
    initiator: r.initiator,
    agentConnectionId: r.agentConnectionId,
    kind: r.kind,
    opClass: r.opClass,
    params: r.params as Record<string, unknown>,
    agentReason: r.agentReason,
    amountBase: r.amountBase === null ? null : toAmount(r.amountBase),
    quote: (r.quote as Quote | null) ?? null,
    verdict: r.verdict,
    verdictCode: r.verdictCode as VerdictCode | null,
    verdictDetail: (r.verdictDetail as StoredOperation["verdictDetail"]) ?? null,
    status: r.status as OperationStatus,
    approvalExpiresAt: r.approvalExpiresAt ? iso(r.approvalExpiresAt) : null,
    idempotencyKey: r.idempotencyKey,
    result: (r.result as Record<string, unknown> | null) ?? null,
    createdAt: iso(r.createdAt),
    decidedAt: r.decidedAt ? iso(r.decidedAt) : null,
    executedAt: r.executedAt ? iso(r.executedAt) : null,
  };
}

/** The mutable columns of an operation, from its record. */
function toRow(op: StoredOperation) {
  const date = (value: string | null) => (value ? new Date(value) : null);
  return {
    mandateVersion: op.mandateVersion,
    initiator: op.initiator,
    agentConnectionId: op.agentConnectionId,
    kind: op.kind,
    opClass: op.opClass,
    params: op.params,
    agentReason: op.agentReason,
    amountBase: op.amountBase,
    quote: op.quote,
    verdict: op.verdict,
    verdictCode: op.verdictCode,
    verdictDetail: op.verdictDetail,
    status: op.status,
    approvalExpiresAt: date(op.approvalExpiresAt),
    idempotencyKey: op.idempotencyKey,
    result: op.result,
    createdAt: new Date(op.createdAt),
    decidedAt: date(op.decidedAt),
    executedAt: date(op.executedAt),
  };
}

function connectionView(row: typeof agentConnections.$inferSelect): AgentConnectionView {
  return {
    id: row.id,
    label: row.label,
    createdAt: iso(row.createdAt),
    lastUsedAt: row.lastUsedAt ? iso(row.lastUsedAt) : null,
    revokedAt: row.revokedAt ? iso(row.revokedAt) : null,
  };
}

/**
 * Runs the queries one after the other. Inside a transaction there is a single connection, and
 * outside one the pool is small (5): sequential keeps both safe. Typed like Promise.all.
 */
async function sequential<T extends readonly (() => Promise<unknown>)[]>(
  tasks: T,
): Promise<{ -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const out: unknown[] = [];
  for (const task of tasks) out.push(await task());
  return out as { -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> };
}


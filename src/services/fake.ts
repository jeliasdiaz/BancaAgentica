// In-memory implementation of the contract (src/services/contracts.ts).
// It runs the real engine (evaluate, evaluateCardCharge) and the real quote math over Belo's prices
// (live in the app through src/adapters/prices, the snapshot in data/ in tests), so the interface
// and the MCP see the same decisions the database version will make. State lives in memory and resets when the process restarts: fine for local work and
// tests, not for the deploy (database implementation: issue #9).
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { evaluateCardCharge, type CardCharge } from "@/domain/engine/card";
import { evaluate, normalizeBelotag } from "@/domain/engine/evaluate";
import {
  classOf,
  mandateRulesSchema,
  type Balance,
  type Bucket,
  type EvaluationContext,
  type Evaluation,
  type Mandate,
  type MandateRules,
  type Proposal,
  type TemplateId,
} from "@/domain/engine/rules";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { explain } from "@/domain/explain";
import { Decimal, dec, isPositiveAmount, toAmount, type Amount } from "@/domain/money";
import { beloPrices, snapshotPrices, type PriceSnapshot } from "@/adapters/prices/belo-public";
import { buildQuote, toBase, type PriceBook, type Quote } from "@/domain/quote";
import { localDayRange, localMonthRange } from "@/domain/time";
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

/** Always available in the fake, seeded on first use with the Freelancer template. */
export const DEMO_ACCOUNT_ID = "demo";

const APPROVAL_TTL_MS = 15 * 60_000;
const RECENT_ACTIVITY = 20;

/** Where prices come from: Belo's public API in the app, the fixed snapshot in tests. */
export type PriceSource = { getPrices(): Promise<PriceSnapshot> };
const SNAPSHOT_SOURCE: PriceSource = { getPrices: async () => snapshotPrices() };

type StoredOperation = Omit<OperationRecord, "explanation">;
type MandateState = Omit<Mandate, "status"> & { status: Mandate["status"] };
type ConnectionState = AgentConnectionView & { tokenHash: string };

type AccountState = {
  account: AccountView;
  balances: Map<string, Decimal>;
  recipients: RecipientView[];
  /** History of versions; the last one is the current mandate (active or revoked). */
  mandates: MandateState[];
  card: CardView;
  operations: StoredOperation[];
  connections: ConnectionState[];
};

export type FakeOptions = {
  /** Injectable clock, for tests. */
  now?: () => Date;
  /** Prices. Default: the snapshot, so tests never touch the network. */
  prices?: PriceSource;
};

export function createFakeServices(options: FakeOptions = {}): Services {
  const clock = options.now ?? (() => new Date());
  const priceSource = options.prices ?? SNAPSHOT_SOURCE;
  const accounts = new Map<string, AccountState>();
  const tokens = new Map<string, { accountId: string; connectionId: string }>();

  function stateOf(accountId: string): AccountState {
    let state = accounts.get(accountId);
    if (!state && accountId === DEMO_ACCOUNT_ID) {
      state = seed(DEMO_ACCOUNT_ID, "freelancer", clock());
      accounts.set(accountId, state);
    }
    if (!state) throw new ServiceError("not_found", `No existe la cuenta ${accountId}.`);
    return state;
  }

  function operationOf(state: AccountState, operationId: string): StoredOperation {
    const op = state.operations.find((item) => item.id === operationId);
    if (!op) throw new ServiceError("not_found", `No existe la operación ${operationId}.`);
    return op;
  }

  function expireDue(state: AccountState, at: Date) {
    for (const op of state.operations) {
      if (op.status === "pending_approval" && op.approvalExpiresAt && at.getTime() > Date.parse(op.approvalExpiresAt)) {
        op.status = "expired";
        op.decidedAt = op.approvalExpiresAt;
      }
    }
  }

  function contextFor(state: AccountState, at: Date, quote?: Quote): EvaluationContext {
    const timezone = state.account.timezone;
    const day = localDayRange(at, timezone);
    const month = localMonthRange(at, timezone);
    const within = (op: StoredOperation, range: { start: Date; end: Date }) => {
      const t = Date.parse(op.executedAt ?? "");
      return t >= range.start.getTime() && t < range.end.getTime();
    };
    const outbound = state.operations.filter((op) => op.opClass === "outbound" && op.status === "executed");
    const thisMonth = outbound.filter((op) => within(op, month));
    const toRecipient: Record<string, Amount> = {};
    for (const op of thisMonth) {
      const to = normalizeBelotag(String(op.params.to));
      toRecipient[to] = toAmount(dec(toRecipient[to] ?? "0").plus(op.amountBase ?? "0"));
    }
    return {
      now: at,
      timezone,
      baseCurrency: state.account.baseCurrency,
      recipients: state.recipients.map((r) => r.belotag),
      balances: balanceList(state),
      outboundToday: sumBase(outbound.filter((op) => within(op, day))),
      outboundThisMonth: sumBase(thisMonth),
      outboundToRecipientThisMonth: toRecipient,
      quote,
      // The reserve comes from the person's fixed expenses, not from the mandate's obligations (#44, #46).
      monthlyFixedExpenses: state.account.monthlyFixedExpenses,
    };
  }

  function toEngineProposal(
    state: AccountState,
    input: ProposalInput,
    prices: PriceSnapshot,
  ): { proposal: Proposal; quote?: Quote } {
    const book = prices.book;
    const base = state.account.baseCurrency;
    switch (input.kind) {
      case "payment":
        return {
          proposal: {
            kind: "payment",
            params: { to: input.to, amount: input.amount, currency: input.currency },
            amountBase: amountInBase(book, input.amount, input.currency, base),
          },
        };
      case "conversion": {
        const quote = isPositiveAmount(input.amount)
          ? (buildQuote(book, input.from, input.to, input.amount, prices) ?? undefined)
          : undefined;
        return {
          proposal: {
            kind: "conversion",
            params: { from: input.from, to: input.to, amount: input.amount },
            amountBase: amountInBase(book, input.amount, input.from, base),
          },
          quote,
        };
      }
      case "yield_deposit":
      case "yield_withdraw":
        return {
          proposal: {
            kind: input.kind,
            params: { currency: input.currency, amount: input.amount },
            amountBase: amountInBase(book, input.amount, input.currency, base),
          },
        };
      case "mandate_change": {
        const parsed = mandateRulesSchema.safeParse(input.rules);
        if (!parsed.success) {
          throw new ServiceError("invalid_input", `Las reglas propuestas no son válidas: ${parsed.error.message}`);
        }
        return { proposal: { kind: "mandate_change", params: { rules: parsed.data } } };
      }
    }
  }

  function decide(state: AccountState, op: StoredOperation, evaluation: Evaluation) {
    op.verdict = evaluation.verdict;
    op.verdictCode = evaluation.code;
    op.verdictDetail = { ...evaluation.detail, rule: evaluation.rule };
  }

  function execute(state: AccountState, op: StoredOperation, at: Date) {
    const p = op.params;
    switch (op.kind) {
      case "payment":
        move(state, String(p.currency), "available", `-${p.amount}`);
        op.result = { paid: p.amount, currency: p.currency, to: normalizeBelotag(String(p.to)) };
        break;
      case "conversion": {
        const q = op.quote;
        if (!q) throw new Error("Una conversión sin cotización no se ejecuta.");
        move(state, q.from, "available", `-${q.amountIn}`);
        move(state, q.to, "available", q.amountOut);
        op.result = { from: q.from, amountIn: q.amountIn, to: q.to, amountOut: q.amountOut, rate: q.rate, cost: q.cost, pair: q.pair };
        break;
      }
      case "yield_deposit":
        move(state, String(p.currency), "available", `-${p.amount}`);
        move(state, String(p.currency), "yield", String(p.amount));
        op.result = { moved: p.amount, currency: p.currency, to: "yield" };
        break;
      case "yield_withdraw":
        move(state, String(p.currency), "yield", `-${p.amount}`);
        move(state, String(p.currency), "available", String(p.amount));
        op.result = { moved: p.amount, currency: p.currency, to: "available" };
        break;
      case "mandate_change": {
        const current = currentMandate(state);
        if (current.status === "active") current.status = "superseded";
        state.mandates.push({
          id: randomUUID(),
          version: current.version + 1,
          template: current.template,
          status: "active",
          rules: p.rules as MandateRules,
        });
        op.result = { newVersion: current.version + 1 };
        break;
      }
      default:
        throw new Error(`El fake no sabe ejecutar "${op.kind}" como propuesta.`);
    }
    op.status = "executed";
    op.executedAt = iso(at);
    op.decidedAt ??= iso(at);
  }

  function newOperation(state: AccountState, fields: Partial<StoredOperation> & Pick<StoredOperation, "kind" | "initiator" | "params" | "status">, at: Date): StoredOperation {
    const op: StoredOperation = {
      id: randomUUID(),
      accountId: state.account.id,
      mandateVersion: currentMandate(state).version,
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
    state.operations.push(op);
    return op;
  }

  function resultOf(state: AccountState, op: StoredOperation): OperationResult {
    return {
      operationId: op.id,
      status: op.status,
      verdict: op.verdict,
      code: op.verdictCode,
      detail: op.verdictDetail ?? {},
      explanation: explanationOf(state, op),
      nextStep: nextStepFor(op, state.account.timezone),
    };
  }

  function recordOf(state: AccountState, op: StoredOperation): OperationRecord {
    return { ...op, explanation: explanationOf(state, op) };
  }

  function mandateView(state: AccountState): MandateView {
    const m = currentMandate(state);
    return {
      id: m.id,
      version: m.version,
      template: m.template,
      status: m.status,
      rules: m.rules,
      expiresAt: m.rules.expires_at,
      recipients: state.recipients.map((r) => ({ ...r })),
    };
  }

  function newestFirst(state: AccountState): StoredOperation[] {
    return [...state.operations].reverse();
  }

  const services: Services = {
    async getAccountOverview(accountId): Promise<AccountOverview> {
      const state = stateOf(accountId);
      expireDue(state, clock());
      return {
        account: { ...state.account },
        balances: balanceList(state),
        card: { ...state.card },
        mandate: mandateView(state),
        pendingApprovals: newestFirst(state)
          .filter((op) => op.status === "pending_approval")
          .map((op) => recordOf(state, op)),
        recentActivity: newestFirst(state)
          .slice(0, RECENT_ACTIVITY)
          .map((op) => recordOf(state, op)),
      };
    },

    async getMandate(accountId) {
      return mandateView(stateOf(accountId));
    },

    async listOperations(accountId, filter = {}) {
      const state = stateOf(accountId);
      expireDue(state, clock());
      return newestFirst(state)
        .filter((op) => !filter.status || op.status === filter.status)
        .slice(0, filter.limit ?? 50)
        .map((op) => recordOf(state, op));
    },

    async getOperation(accountId, operationId) {
      const state = stateOf(accountId);
      expireDue(state, clock());
      const op = state.operations.find((item) => item.id === operationId);
      return op ? recordOf(state, op) : null;
    },

    async getQuote(accountId, from, to, amount) {
      stateOf(accountId);
      if (!isPositiveAmount(amount)) {
        throw new ServiceError("invalid_input", "El monto debe ser un decimal mayor que cero.");
      }
      const prices = await priceSource.getPrices();
      return buildQuote(prices.book, from, to, amount, prices);
    },

    async proposeOperation(accountId, input: ProposeInput) {
      // Prices first: after this await nothing yields, so no other call can touch the state midway.
      const prices = await priceSource.getPrices();
      const state = stateOf(accountId);
      const at = clock();
      expireDue(state, at);
      if (!input.reason?.trim()) {
        throw new ServiceError("invalid_input", "Toda propuesta necesita un motivo (reason).");
      }
      if (input.idempotencyKey) {
        const existing = state.operations.find((op) => op.idempotencyKey === input.idempotencyKey);
        if (existing) return resultOf(state, existing);
      }

      const { proposal, quote } = toEngineProposal(state, input.proposal, prices);
      const evaluation = evaluate({
        proposal,
        mandate: currentMandate(state),
        context: contextFor(state, at, quote),
        mode: "propose",
      });
      const status: OperationStatus =
        evaluation.verdict === "auto" ? "executed" : evaluation.verdict === "needs_approval" ? "pending_approval" : "blocked";

      const op = newOperation(
        state,
        {
          kind: input.proposal.kind,
          initiator: input.initiator,
          agentConnectionId: input.agentConnectionId ?? null,
          params: paramsOf(input.proposal),
          agentReason: input.reason.trim(),
          amountBase: "amountBase" in proposal ? proposal.amountBase : null,
          quote: quote ?? null,
          status: status === "executed" ? "executing" : status,
          approvalExpiresAt: status === "pending_approval" ? iso(new Date(at.getTime() + APPROVAL_TTL_MS)) : null,
          idempotencyKey: input.idempotencyKey ?? null,
          decidedAt: status === "pending_approval" ? null : iso(at),
        },
        at,
      );
      decide(state, op, evaluation);
      if (status === "executed") execute(state, op, at);
      return resultOf(state, op);
    },

    async approveOperation(accountId, operationId) {
      const prices = await priceSource.getPrices();
      const state = stateOf(accountId);
      const at = clock();
      expireDue(state, at);
      const op = operationOf(state, operationId);
      if (op.status !== "pending_approval") return resultOf(state, op);

      // Prices may have moved since the proposal: the hard rules (spread_max included) run again with a
      // fresh quote. The tolerance against the approved price lives in the database version (#11).
      const input = { kind: op.kind, ...op.params } as ProposalInput;
      const { proposal, quote } = toEngineProposal(state, input, prices);
      const evaluation = evaluate({
        proposal,
        mandate: currentMandate(state),
        context: contextFor(state, at, quote),
        mode: "approved",
      });
      op.decidedAt = iso(at);
      if (evaluation.verdict === "blocked") {
        op.status = "blocked";
        decide(state, op, evaluation);
        return resultOf(state, op);
      }
      if (quote) op.quote = quote;
      execute(state, op, at);
      op.result = { ...op.result, approvedByPerson: true };
      return resultOf(state, op);
    },

    async rejectOperation(accountId, operationId) {
      const state = stateOf(accountId);
      const at = clock();
      expireDue(state, at);
      const op = operationOf(state, operationId);
      if (op.status === "pending_approval") {
        op.status = "rejected";
        op.decidedAt = iso(at);
      }
      return resultOf(state, op);
    },

    async freezeCard(accountId, { by, reason, agentConnectionId }) {
      const state = stateOf(accountId);
      const at = clock();
      const alreadyFrozen = state.card.status === "frozen";
      if (!alreadyFrozen) {
        state.card = { status: "frozen", frozenReason: reason, frozenBy: by, frozenAt: iso(at) };
      }
      const op = newOperation(
        state,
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
      return resultOf(state, op);
    },

    async unfreezeCard(accountId) {
      const state = stateOf(accountId);
      const at = clock();
      const alreadyActive = state.card.status === "active";
      state.card = { status: "active", frozenReason: null, frozenBy: null, frozenAt: null };
      const op = newOperation(
        state,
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
      return resultOf(state, op);
    },

    async setTemplate(accountId, template) {
      const state = stateOf(accountId);
      const current = currentMandate(state);
      if (current.status === "active") current.status = "superseded";
      state.mandates.push({
        id: randomUUID(),
        version: current.version + 1,
        template,
        status: "active",
        rules: rulesFromTemplate(template, clock()),
      });
      return mandateView(state);
    },

    async revokeMandate(accountId) {
      const state = stateOf(accountId);
      const at = clock();
      const current = currentMandate(state);
      current.status = "revoked";
      for (const op of state.operations) {
        if (op.status === "pending_approval") {
          op.status = "rejected";
          op.decidedAt = iso(at);
          op.result = { reason: "mandate_revoked" };
        }
      }
      return mandateView(state);
    },

    async addRecipient(accountId, recipient) {
      const state = stateOf(accountId);
      const belotag = normalizeBelotag(recipient.belotag);
      if (!belotag) throw new ServiceError("invalid_input", "El belotag no puede estar vacío.");
      const existing = state.recipients.find((r) => r.belotag === belotag);
      if (existing) existing.displayName = recipient.displayName;
      else state.recipients.push({ belotag, displayName: recipient.displayName });
      return mandateView(state);
    },

    async removeRecipient(accountId, belotag) {
      const state = stateOf(accountId);
      const tag = normalizeBelotag(belotag);
      state.recipients = state.recipients.filter((r) => r.belotag !== tag);
      return mandateView(state);
    },

    async recordIncome(accountId, { currency, amount, from }) {
      const { book } = await priceSource.getPrices();
      const state = stateOf(accountId);
      const at = clock();
      if (!isPositiveAmount(amount)) {
        throw new ServiceError("invalid_input", "El monto debe ser un decimal mayor que cero.");
      }
      move(state, currency, "available", amount);
      const op = newOperation(
        state,
        {
          kind: "income",
          initiator: "simulator",
          params: { from, currency, amount },
          amountBase: toBase(book, amount, currency, state.account.baseCurrency),
          status: "executed",
          decidedAt: iso(at),
          executedAt: iso(at),
          result: { received: amount, currency },
        },
        at,
      );
      return resultOf(state, op);
    },

    async cardCharge(accountId, charge: CardCharge) {
      const { book } = await priceSource.getPrices();
      const state = stateOf(accountId);
      const at = clock();
      const evaluation = evaluateCardCharge({
        charge,
        card: { status: state.card.status },
        subscriptions: [],
        balances: balanceList(state),
      });
      const initiator: Initiator = charge.recurring ? "merchant" : "person";
      const approved = evaluation.verdict === "auto";
      const op = newOperation(
        state,
        {
          kind: "card_charge",
          initiator,
          params: { ...charge },
          amountBase: isPositiveAmount(charge.amount)
            ? toBase(book, charge.amount, charge.currency, state.account.baseCurrency)
            : null,
          status: approved ? "executed" : "blocked",
          decidedAt: iso(at),
          executedAt: approved ? iso(at) : null,
        },
        at,
      );
      decide(state, op, evaluation);
      if (approved) {
        move(state, charge.currency, "available", `-${charge.amount}`);
        op.result = { charged: charge.amount, currency: charge.currency, merchant: charge.merchant };
      }
      return resultOf(state, op);
    },

    async createDemoAccount(input = {}) {
      const accountId = randomUUID();
      accounts.set(accountId, seed(accountId, input.template ?? "freelancer", clock()));
      return { accountId };
    },

    async resetDemoAccount(accountId) {
      const state = stateOf(accountId);
      const fresh = seed(accountId, currentMandate(state).template, clock());
      fresh.connections = state.connections;
      accounts.set(accountId, fresh);
    },

    async createAgentConnection(accountId, label) {
      const state = stateOf(accountId);
      const token = `bm_${randomBytes(24).toString("base64url")}`;
      const connection: ConnectionState = {
        id: randomUUID(),
        label,
        createdAt: iso(clock()),
        lastUsedAt: null,
        revokedAt: null,
        tokenHash: hashToken(token),
      };
      state.connections.push(connection);
      tokens.set(connection.tokenHash, { accountId, connectionId: connection.id });
      return { connection: connectionView(connection), token };
    },

    async listAgentConnections(accountId) {
      return stateOf(accountId).connections.map(connectionView);
    },

    async revokeAgentConnection(accountId, connectionId) {
      const state = stateOf(accountId);
      const connection = state.connections.find((c) => c.id === connectionId);
      if (!connection) throw new ServiceError("not_found", `No existe la conexión ${connectionId}.`);
      connection.revokedAt ??= iso(clock());
      tokens.delete(connection.tokenHash);
    },

    async resolveToken(token) {
      const entry = tokens.get(hashToken(token));
      if (!entry) return null;
      const connection = accounts.get(entry.accountId)?.connections.find((c) => c.id === entry.connectionId);
      if (!connection || connection.revokedAt) return null;
      connection.lastUsedAt = iso(clock());
      return { ...entry };
    },
  };

  return services;
}

// One shared instance per server process (it survives hot reloads in development).
const globalForFake = globalThis as unknown as { bancaFakeServices?: Services };

export function getFakeServices(): Services {
  // The app quotes with Belo's live prices (60 s cache, snapshot when the API fails: #10, #63).
  globalForFake.bancaFakeServices ??= createFakeServices({ prices: beloPrices });
  return globalForFake.bancaFakeServices;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function seed(accountId: string, template: TemplateId, at: Date): AccountState {
  return {
    account: {
      id: accountId,
      displayName: "Cuenta de demo",
      belotag: accountId === DEMO_ACCOUNT_ID ? "demo" : `demo-${accountId.slice(0, 8)}`,
      timezone: "America/Bogota",
      baseCurrency: "COLt",
      // Fixed expenses of the person (rent): with 30 days of reserve, $1.900.000 stays liquid.
      monthlyFixedExpenses: "1900000",
    },
    balances: new Map([
      [balanceKey("COLt", "available"), dec("8000000")],
      [balanceKey("USDT", "available"), dec("1500")],
    ]),
    recipients: [
      { belotag: "casero", displayName: "Casero (arriendo)" },
      { belotag: "internet-hogar", displayName: "Internet del hogar" },
    ],
    mandates: [{ id: randomUUID(), version: 1, template, status: "active", rules: rulesFromTemplate(template, at) }],
    card: { status: "active", frozenReason: null, frozenBy: null, frozenAt: null },
    operations: [],
    connections: [],
  };
}

function currentMandate(state: AccountState): MandateState {
  return state.mandates[state.mandates.length - 1];
}

function balanceKey(currency: string, bucket: Bucket): string {
  return `${currency}|${bucket}`;
}

function balanceList(state: AccountState): Balance[] {
  return [...state.balances.entries()].map(([key, amount]) => {
    const [currency, bucket] = key.split("|") as [string, Bucket];
    return { currency, bucket, amount: toAmount(amount) };
  });
}

/** Adds a signed amount ("-1800000" debits). The engine already checked funds; this is a last guard. */
function move(state: AccountState, currency: string, bucket: Bucket, signedAmount: string) {
  const key = balanceKey(currency, bucket);
  const next = (state.balances.get(key) ?? dec(0)).plus(signedAmount);
  if (next.isNegative()) throw new Error(`Saldo negativo en ${currency} (${bucket}): el motor debió bloquearlo.`);
  state.balances.set(key, next);
}

function sumBase(ops: StoredOperation[]): Amount {
  return toAmount(ops.reduce((acc, op) => acc.plus(op.amountBase ?? "0"), dec(0)));
}

/** Base-currency equivalent at the mid price. An invalid amount yields "0" so the engine rejects it. */
function amountInBase(book: PriceBook, amount: string, currency: string, base: string): Amount {
  if (!isPositiveAmount(amount)) return "0";
  const value = toBase(book, amount, currency, base);
  if (value === null) {
    throw new ServiceError("invalid_input", `No hay precio para llevar ${currency} a ${base}.`);
  }
  return value;
}

function paramsOf(input: ProposalInput): Record<string, unknown> {
  const params: Record<string, unknown> = { ...input };
  delete params.kind;
  return params;
}

function connectionView(connection: ConnectionState): AgentConnectionView {
  return {
    id: connection.id,
    label: connection.label,
    createdAt: connection.createdAt,
    lastUsedAt: connection.lastUsedAt,
    revokedAt: connection.revokedAt,
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function iso(date: Date): string {
  return date.toISOString();
}

function asText(value: unknown): string | undefined {
  return value === undefined || value === null ? undefined : String(value);
}

/** Plain-language explanation from the record only (explain(), docs/arquitectura.md §9). */
function explanationOf(state: AccountState, op: StoredOperation): string {
  return explain({
    kind: op.kind,
    status: op.status === "executing" ? "executed" : op.status,
    params: op.params,
    amountBase: op.amountBase,
    agentReason: op.agentReason,
    verdict: op.verdict,
    verdictCode: op.verdictCode,
    verdictDetail: op.verdictDetail,
    quote: op.quote,
    result: op.result ? { amountOut: asText(op.result.amountOut), cost: asText(op.result.cost) } : null,
    mandateTemplate: state.mandates.find((m) => m.version === op.mandateVersion)?.template ?? null,
    baseCurrency: state.account.baseCurrency,
    timezone: state.account.timezone,
  }).text;
}

function nextStepFor(op: StoredOperation, timezone: string): string | null {
  if (op.status === "pending_approval" && op.approvalExpiresAt) {
    const until = new Intl.DateTimeFormat("es-CO", { timeZone: timezone, hour: "numeric", minute: "2-digit" }).format(
      new Date(op.approvalExpiresAt),
    );
    // "a. m." already ends in a period: keep the time at the end of the sentence, not before another period.
    return `La persona puede aprobarla en la app hasta las ${until}`;
  }
  if (op.status !== "blocked") return null;
  switch (op.verdictCode) {
    case "unknown_recipient":
      return "Solo la persona puede agregar destinatarios, desde la app.";
    case "out_of_scope":
      return "Este mandato no permite esta operación. La persona puede cambiar de plantilla en la app.";
    case "mandate_revoked":
    case "mandate_expired":
      return "La persona tiene que firmar un mandato nuevo en la app.";
    case "spread_too_high":
      return "El spread está por encima del máximo del mandato. Conviene intentarlo más tarde.";
    case "missing_quote":
      return "No hay cotización directa para ese par de monedas.";
    case "insufficient_funds":
      return "No hay saldo suficiente.";
    case "monthly_hard_limit":
      return "Se alcanzó el tope del mes de este mandato.";
    case "exceeds_surplus":
      return "Solo se puede mover a rendimientos lo que pase de la reserva.";
    case "card_frozen":
      return "La tarjeta está congelada; solo la persona puede descongelarla.";
    case "invalid_proposal":
      return "Revisa la propuesta: el monto debe ser un decimal mayor que cero.";
    default:
      return null;
  }
}

// In-memory implementation of the contract (src/services/contracts.ts).
// It runs the real engine (evaluate, evaluateCardCharge) and the real quote math over Belo's prices
// (live in the app through src/adapters/prices, the snapshot in data/ in tests). The decisions, the
// effects on balances and the texts come from ./common, shared with the Postgres version (./db.ts),
// so both behave the same. State lives in memory and resets when the process restarts: fine for
// local work and tests, not for the deploy (use SERVICES=db there).
import { randomUUID } from "node:crypto";
import { evaluateCardCharge, type CardCharge } from "@/domain/engine/card";
import { evaluate, normalizeBelotag } from "@/domain/engine/evaluate";
import { classOf, type Balance, type Bucket, type Mandate, type MandateRules } from "@/domain/engine/rules";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { Decimal, dec, isPositiveAmount, toAmount } from "@/domain/money";
import { beloPrices } from "@/adapters/prices/belo-public";
import { buildQuote, toBase } from "@/domain/quote";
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
  recordOf as recordWith,
  resultOf as resultWith,
  seedData,
  statusOf,
  toEngineProposal,
  verdictFields,
  type Move,
  type PriceSource,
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
  type ProposalInput,
  type ProposeInput,
  type RecipientView,
  type Services,
} from "./contracts";

export { DEMO_ACCOUNT_ID, type PriceSource } from "./common";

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

  function contextFor(state: AccountState, at: Date, quote?: Parameters<typeof buildContext>[0]["quote"]) {
    return buildContext({
      account: state.account,
      recipients: state.recipients,
      balances: balanceList(state),
      outbound: state.operations.filter((op) => op.opClass === "outbound" && op.status === "executed"),
      at,
      quote,
    });
  }

  function execute(state: AccountState, op: StoredOperation, at: Date) {
    const { moves, result } = effectsOf(op);
    for (const m of moves) move(state, m);
    op.result = result;
    if (op.kind === "mandate_change") {
      const current = currentMandate(state);
      if (current.status === "active") current.status = "superseded";
      state.mandates.push({
        id: randomUUID(),
        version: current.version + 1,
        template: current.template,
        status: "active",
        rules: op.params.rules as MandateRules,
      });
      op.result = { newVersion: current.version + 1 };
    }
    op.status = "executed";
    op.executedAt = iso(at);
    op.decidedAt ??= iso(at);
  }

  function newOperation(
    state: AccountState,
    fields: Partial<StoredOperation> & Pick<StoredOperation, "kind" | "initiator" | "params" | "status">,
    at: Date,
  ): StoredOperation {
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

  function ctxOf(state: AccountState) {
    return {
      account: state.account,
      templateOf: (version: number | null) => state.mandates.find((m) => m.version === version)?.template ?? null,
    };
  }

  function resultOf(state: AccountState, op: StoredOperation): OperationResult {
    return resultWith(op, ctxOf(state));
  }

  function recordOf(state: AccountState, op: StoredOperation): OperationRecord {
    return recordWith(op, ctxOf(state));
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

      const { proposal, quote } = toEngineProposal(state.account.baseCurrency, input.proposal, prices);
      const evaluation = evaluate({
        proposal,
        mandate: currentMandate(state),
        context: contextFor(state, at, quote),
        mode: "propose",
      });
      const status = statusOf(evaluation);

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
          ...verdictFields(evaluation),
        },
        at,
      );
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
      // fresh quote. The tolerance against the approved price is issue #11.
      const input = { kind: op.kind, ...op.params } as ProposalInput;
      const { proposal, quote } = toEngineProposal(state.account.baseCurrency, input, prices);
      const evaluation = evaluate({
        proposal,
        mandate: currentMandate(state),
        context: contextFor(state, at, quote),
        mode: "approved",
      });
      op.decidedAt = iso(at);
      if (evaluation.verdict === "blocked") {
        op.status = "blocked";
        Object.assign(op, verdictFields(evaluation));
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
      move(state, { currency, bucket: "available", delta: amount });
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
          ...verdictFields(evaluation),
        },
        at,
      );
      if (approved) {
        move(state, { currency: charge.currency, bucket: "available", delta: `-${charge.amount}` });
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
      const token = newToken();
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

function seed(accountId: string, template: AccountState["mandates"][number]["template"], at: Date): AccountState {
  const data = seedData(accountId, template, at);
  return {
    account: { id: accountId, ...data.account },
    balances: new Map(data.balances.map((b) => [balanceKey(b.currency, b.bucket), dec(b.amount)])),
    recipients: data.recipients.map((r) => ({ ...r })),
    mandates: [{ id: randomUUID(), version: 1, template, status: "active", rules: data.rules }],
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

/** Applies a signed change. The engine already checked funds; this is a last guard. */
function move(state: AccountState, { currency, bucket, delta }: Move) {
  const key = balanceKey(currency, bucket);
  const next = (state.balances.get(key) ?? dec(0)).plus(delta);
  if (next.isNegative()) throw new Error(`Saldo negativo en ${currency} (${bucket}): el motor debió bloquearlo.`);
  state.balances.set(key, next);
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

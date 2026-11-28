// CONTRACT: changing this file needs a PR labeled `contrato` and a review from the lanes that use it
// (Interfaz and MCP). See docs/plan.md.
//
// What the interface (server actions) and the MCP server call. Two implementations:
// - src/services/fake.ts: in memory, runs the real engine. Default while the database one is built.
// - the database implementation (issue #9), same behavior over Postgres.
// Subscriptions (M3) get added with their own `contrato` PR.
import type { CardCharge, CardStatus } from "@/domain/engine/card";
import type {
  Bucket,
  MandateRules,
  MandateStatus,
  OperationClass,
  OperationKind,
  TemplateId,
  Verdict,
  VerdictCode,
} from "@/domain/engine/rules";
import type { Amount } from "@/domain/money";
import type { Quote } from "@/domain/quote";

export type Initiator = "agent" | "simulator" | "person" | "merchant";

export type OperationStatus =
  | "pending_approval"
  | "executing"
  | "executed"
  | "blocked"
  | "rejected"
  | "expired"
  | "failed";

export type VerdictDetail = Record<string, string | number | null>;

/** One row of the record (`operations` in src/db/schema.ts). Dates are ISO strings. */
export type OperationRecord = {
  id: string;
  accountId: string;
  mandateVersion: number | null;
  initiator: Initiator;
  agentConnectionId: string | null;
  kind: OperationKind;
  opClass: OperationClass;
  params: Record<string, unknown>;
  /** The agent's own words; the interface shows them as the agent's. */
  agentReason: string | null;
  amountBase: Amount | null;
  quote: Quote | null;
  verdict: Verdict | null;
  verdictCode: VerdictCode | null;
  verdictDetail: VerdictDetail | null;
  status: OperationStatus;
  approvalExpiresAt: string | null;
  idempotencyKey: string | null;
  result: Record<string, unknown> | null;
  createdAt: string;
  decidedAt: string | null;
  executedAt: string | null;
  /** Plain-language explanation, built only from the data above (explain(), issue #21). */
  explanation: string;
};

/** What every action that touches money returns, to the interface and to the agent. */
export type OperationResult = {
  operationId: string;
  status: OperationStatus;
  verdict: Verdict | null;
  code: VerdictCode | null;
  detail: VerdictDetail;
  explanation: string;
  /** What should happen next, in Spanish (for the agent to relay). null when nothing is pending. */
  nextStep: string | null;
};

/** What an agent (or the simulator) proposes. The service computes `amountBase` with the quote of the moment. */
export type ProposalInput =
  | { kind: "payment"; to: string; amount: Amount; currency: string; concept?: string }
  | { kind: "conversion"; from: string; to: string; amount: Amount }
  | { kind: "yield_deposit" | "yield_withdraw"; currency: string; amount: Amount }
  | { kind: "mandate_change"; rules: MandateRules };

export type ProposeInput = {
  proposal: ProposalInput;
  /** Why the agent proposes it. Required: it is part of the explanation. */
  reason: string;
  initiator: "agent" | "simulator";
  agentConnectionId?: string;
  /** Same key on the same account returns the same operation: never executed twice. */
  idempotencyKey?: string;
};

export type BalanceView = { currency: string; bucket: Bucket; amount: Amount };
export type RecipientView = { belotag: string; displayName: string };

export type MandateView = {
  id: string;
  version: number;
  template: TemplateId;
  status: MandateStatus;
  rules: MandateRules;
  expiresAt: string | null;
  /** Only the person edits this list. */
  recipients: RecipientView[];
};

export type CardView = {
  status: CardStatus;
  frozenReason: string | null;
  frozenBy: "agent" | "person" | null;
  frozenAt: string | null;
};

export type AccountView = {
  id: string;
  displayName: string;
  belotag: string;
  timezone: string;
  baseCurrency: string;
  /** The person's monthly fixed expenses, in base currency. Defines the reserve (rule 7). */
  monthlyFixedExpenses: Amount;
};

export type AccountOverview = {
  account: AccountView;
  balances: BalanceView[];
  card: CardView;
  mandate: MandateView;
  pendingApprovals: OperationRecord[];
  /** Most recent first. */
  recentActivity: OperationRecord[];
};

export type AgentConnectionView = {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type ServiceErrorCode = "not_found" | "invalid_input";

/** Thrown for unknown accounts or operations and for inputs the engine cannot even evaluate. */
export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export interface Services {
  // ── Reading (interface and MCP) ──────────────────────────────────────────
  getAccountOverview(accountId: string): Promise<AccountOverview>;
  getMandate(accountId: string): Promise<MandateView>;
  listOperations(
    accountId: string,
    filter?: { status?: OperationStatus; limit?: number },
  ): Promise<OperationRecord[]>;
  getOperation(accountId: string, operationId: string): Promise<OperationRecord | null>;
  /** null when there is no direct pair between the two currencies. */
  getQuote(accountId: string, from: string, to: string, amount: Amount): Promise<Quote | null>;

  // ── The agent (MCP) or the simulator ─────────────────────────────────────
  /** The engine decides: executed (auto), pending_approval (aprobar) or blocked (bloquear). */
  proposeOperation(accountId: string, input: ProposeInput): Promise<OperationResult>;
  /** A brake: always allowed, never passes through spending rules. */
  freezeCard(
    accountId: string,
    input: { by: "agent" | "person"; reason: string; agentConnectionId?: string },
  ): Promise<OperationResult>;

  // ── Only the person (interface) ──────────────────────────────────────────
  /** Re-checks the hard rules (mode "approved") before executing. Approving twice is harmless. */
  approveOperation(accountId: string, operationId: string): Promise<OperationResult>;
  rejectOperation(accountId: string, operationId: string): Promise<OperationResult>;
  unfreezeCard(accountId: string): Promise<OperationResult>;
  setTemplate(accountId: string, template: TemplateId): Promise<MandateView>;
  revokeMandate(accountId: string): Promise<MandateView>;
  addRecipient(accountId: string, recipient: RecipientView): Promise<MandateView>;
  removeRecipient(accountId: string, belotag: string): Promise<MandateView>;

  // ── Simulator events ─────────────────────────────────────────────────────
  recordIncome(
    accountId: string,
    input: { currency: string; amount: Amount; from: string },
  ): Promise<OperationResult>;
  /** A card charge decided on the spot (auto or blocked): a card terminal does not wait for a human. */
  cardCharge(accountId: string, input: CardCharge): Promise<OperationResult>;

  // ── Demo accounts ────────────────────────────────────────────────────────
  createDemoAccount(input?: { template?: TemplateId }): Promise<{ accountId: string }>;
  resetDemoAccount(accountId: string): Promise<void>;

  // ── Connected agents (MCP tokens) ────────────────────────────────────────
  /** The token is returned only here, once; only its hash is stored. */
  createAgentConnection(
    accountId: string,
    label: string,
  ): Promise<{ connection: AgentConnectionView; token: string }>;
  listAgentConnections(accountId: string): Promise<AgentConnectionView[]>;
  revokeAgentConnection(accountId: string, connectionId: string): Promise<void>;
  /** For the MCP route: null when the token is unknown or revoked. */
  resolveToken(token: string): Promise<{ accountId: string; connectionId: string } | null>;
}

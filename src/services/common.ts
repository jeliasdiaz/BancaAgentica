// What the in-memory fake (fake.ts) and the Postgres implementation (db.ts) share, so both make
// exactly the same decisions: engine inputs, balance effects, seed data, explanations and next steps.
// Pure functions only: no state, no I/O.
import { createHash, randomBytes } from "node:crypto";
import { normalizeBelotag } from "@/domain/engine/evaluate";
import {
  mandateRulesSchema,
  type Balance,
  type Bucket,
  type EvaluationContext,
  type Evaluation,
  type MandateRules,
  type OperationKind,
  type Proposal,
  type TemplateId,
} from "@/domain/engine/rules";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { explain } from "@/domain/explain";
import { dec, isPositiveAmount, toAmount, type Amount } from "@/domain/money";
import { snapshotPrices, type PriceSnapshot } from "@/adapters/prices/belo-public";
import { buildQuote, toBase, type PriceBook, type Quote } from "@/domain/quote";
import { localDayRange, localMonthRange } from "@/domain/time";
import {
  ServiceError,
  type AccountView,
  type OperationRecord,
  type OperationResult,
  type OperationStatus,
  type ProposalInput,
  type RecipientView,
} from "./contracts";

/** Always available, seeded on first use with the Freelancer template. */
export const DEMO_ACCOUNT_ID = "demo";

export const APPROVAL_TTL_MS = 15 * 60_000;
export const RECENT_ACTIVITY = 20;

/** Where prices come from: Belo's public API in the app, the fixed snapshot in tests. */
export type PriceSource = { getPrices(): Promise<PriceSnapshot> };
export const SNAPSHOT_SOURCE: PriceSource = { getPrices: async () => snapshotPrices() };

export type StoredOperation = Omit<OperationRecord, "explanation">;

// ── Seed ───────────────────────────────────────────────────────────────────

export type SeedData = {
  account: Omit<AccountView, "id">;
  balances: Balance[];
  recipients: RecipientView[];
  template: TemplateId;
  rules: MandateRules;
};

/** The starting point of every demo account (and of a reset). */
export function seedData(accountId: string, template: TemplateId, at: Date): SeedData {
  return {
    account: {
      displayName: "Cuenta de demo",
      belotag: accountId === DEMO_ACCOUNT_ID ? "demo" : `demo-${accountId.slice(0, 8)}`,
      timezone: "America/Bogota",
      baseCurrency: "COLt",
      // Fixed expenses of the person (rent): with 30 days of reserve, $1.900.000 stays liquid.
      monthlyFixedExpenses: "1900000",
    },
    balances: [
      { currency: "COLt", bucket: "available", amount: "8000000" },
      { currency: "USDT", bucket: "available", amount: "1500" },
    ],
    recipients: [
      { belotag: "casero", displayName: "Casero (arriendo)" },
      { belotag: "internet-hogar", displayName: "Internet del hogar" },
    ],
    template,
    rules: rulesFromTemplate(template, at),
  };
}

// ── Engine inputs ──────────────────────────────────────────────────────────

/** The proposal the engine evaluates, with base-currency amounts and a quote at current prices. */
export function toEngineProposal(
  baseCurrency: string,
  input: ProposalInput,
  prices: PriceSnapshot,
): { proposal: Proposal; quote?: Quote } {
  const book = prices.book;
  switch (input.kind) {
    case "payment":
      return {
        proposal: {
          kind: "payment",
          params: { to: input.to, amount: input.amount, currency: input.currency },
          amountBase: amountInBase(book, input.amount, input.currency, baseCurrency),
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
          amountBase: amountInBase(book, input.amount, input.from, baseCurrency),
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
          amountBase: amountInBase(book, input.amount, input.currency, baseCurrency),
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

/** An executed outbound operation, as far as the spending limits care. */
export type OutboundRecord = { params: Record<string, unknown>; amountBase: Amount | null; executedAt: string | null };

/** The engine's context. `outbound` = executed outbound operations (at least those of this local month). */
export function buildContext(input: {
  account: Pick<AccountView, "timezone" | "baseCurrency" | "monthlyFixedExpenses">;
  recipients: RecipientView[];
  balances: Balance[];
  outbound: OutboundRecord[];
  at: Date;
  quote?: Quote;
}): EvaluationContext {
  const { account, at } = input;
  const day = localDayRange(at, account.timezone);
  const month = localMonthRange(at, account.timezone);
  const within = (op: OutboundRecord, range: { start: Date; end: Date }) => {
    const t = Date.parse(op.executedAt ?? "");
    return t >= range.start.getTime() && t < range.end.getTime();
  };
  const thisMonth = input.outbound.filter((op) => within(op, month));
  const toRecipient: Record<string, Amount> = {};
  for (const op of thisMonth) {
    const to = normalizeBelotag(String(op.params.to));
    toRecipient[to] = toAmount(dec(toRecipient[to] ?? "0").plus(op.amountBase ?? "0"));
  }
  return {
    now: at,
    timezone: account.timezone,
    baseCurrency: account.baseCurrency,
    recipients: input.recipients.map((r) => r.belotag),
    balances: input.balances,
    outboundToday: sumBase(input.outbound.filter((op) => within(op, day))),
    outboundThisMonth: sumBase(thisMonth),
    outboundToRecipientThisMonth: toRecipient,
    quote: input.quote,
    // The reserve comes from the person's fixed expenses, not from the mandate's obligations (#44, #46).
    monthlyFixedExpenses: account.monthlyFixedExpenses,
  };
}

export function statusOf(evaluation: Evaluation): "executed" | "pending_approval" | "blocked" {
  return evaluation.verdict === "auto" ? "executed" : evaluation.verdict === "needs_approval" ? "pending_approval" : "blocked";
}

export function verdictFields(evaluation: Evaluation): Pick<StoredOperation, "verdict" | "verdictCode" | "verdictDetail"> {
  return {
    verdict: evaluation.verdict,
    verdictCode: evaluation.code,
    verdictDetail: { ...evaluation.detail, rule: evaluation.rule },
  };
}

// ── Execution ──────────────────────────────────────────────────────────────

/** A signed balance change ("-1800000" debits). */
export type Move = { currency: string; bucket: Bucket; delta: string };

/**
 * What executing a proposal does to the balances, and the result recorded with it.
 * mandate_change moves no money: each implementation writes the new mandate version itself.
 */
export function effectsOf(op: Pick<StoredOperation, "kind" | "params" | "quote">): {
  moves: Move[];
  result: Record<string, unknown>;
} {
  const p = op.params;
  switch (op.kind) {
    case "payment":
      return {
        moves: [{ currency: String(p.currency), bucket: "available", delta: `-${p.amount}` }],
        result: { paid: p.amount, currency: p.currency, to: normalizeBelotag(String(p.to)) },
      };
    case "conversion": {
      const q = op.quote;
      if (!q) throw new Error("Una conversión sin cotización no se ejecuta.");
      return {
        moves: [
          { currency: q.from, bucket: "available", delta: `-${q.amountIn}` },
          { currency: q.to, bucket: "available", delta: q.amountOut },
        ],
        result: { from: q.from, amountIn: q.amountIn, to: q.to, amountOut: q.amountOut, rate: q.rate, cost: q.cost, pair: q.pair },
      };
    }
    case "yield_deposit":
      return {
        moves: [
          { currency: String(p.currency), bucket: "available", delta: `-${p.amount}` },
          { currency: String(p.currency), bucket: "yield", delta: String(p.amount) },
        ],
        result: { moved: p.amount, currency: p.currency, to: "yield" },
      };
    case "yield_withdraw":
      return {
        moves: [
          { currency: String(p.currency), bucket: "yield", delta: `-${p.amount}` },
          { currency: String(p.currency), bucket: "available", delta: String(p.amount) },
        ],
        result: { moved: p.amount, currency: p.currency, to: "available" },
      };
    case "mandate_change":
      return { moves: [], result: {} };
    default:
      throw new Error(`No se sabe ejecutar "${op.kind}" como propuesta.`);
  }
}

// ── Output ─────────────────────────────────────────────────────────────────

export function resultOf(
  op: StoredOperation,
  ctx: { account: Pick<AccountView, "baseCurrency" | "timezone">; templateOf: (version: number | null) => TemplateId | null },
): OperationResult {
  return {
    operationId: op.id,
    status: op.status,
    verdict: op.verdict,
    code: op.verdictCode,
    detail: op.verdictDetail ?? {},
    explanation: explanationOf(op, ctx),
    nextStep: nextStepFor(op, ctx.account.timezone),
  };
}

export function recordOf(
  op: StoredOperation,
  ctx: { account: Pick<AccountView, "baseCurrency" | "timezone">; templateOf: (version: number | null) => TemplateId | null },
): OperationRecord {
  return { ...op, explanation: explanationOf(op, ctx) };
}

/** Plain-language explanation from the record only (explain(), docs/arquitectura.md §9). */
export function explanationOf(
  op: StoredOperation,
  ctx: { account: Pick<AccountView, "baseCurrency" | "timezone">; templateOf: (version: number | null) => TemplateId | null },
): string {
  const status: Exclude<OperationStatus, "executing"> = op.status === "executing" ? "executed" : op.status;
  return explain({
    kind: op.kind as OperationKind,
    status,
    params: op.params,
    amountBase: op.amountBase,
    agentReason: op.agentReason,
    verdict: op.verdict,
    verdictCode: op.verdictCode,
    verdictDetail: op.verdictDetail,
    quote: op.quote,
    result: op.result ? { amountOut: asText(op.result.amountOut), cost: asText(op.result.cost) } : null,
    mandateTemplate: ctx.templateOf(op.mandateVersion),
    baseCurrency: ctx.account.baseCurrency,
    timezone: ctx.account.timezone,
  }).text;
}

export function nextStepFor(op: Pick<StoredOperation, "status" | "approvalExpiresAt" | "verdictCode">, timezone: string): string | null {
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

// ── Small helpers ──────────────────────────────────────────────────────────

export function sumBase(ops: { amountBase: Amount | null }[]): Amount {
  return toAmount(ops.reduce((acc, op) => acc.plus(op.amountBase ?? "0"), dec(0)));
}

/** Base-currency equivalent at the mid price. An invalid amount yields "0" so the engine rejects it. */
export function amountInBase(book: PriceBook, amount: string, currency: string, base: string): Amount {
  if (!isPositiveAmount(amount)) return "0";
  const value = toBase(book, amount, currency, base);
  if (value === null) {
    throw new ServiceError("invalid_input", `No hay precio para llevar ${currency} a ${base}.`);
  }
  return value;
}

export function paramsOf(input: ProposalInput): Record<string, unknown> {
  const params: Record<string, unknown> = { ...input };
  delete params.kind;
  return params;
}

export function newToken(): string {
  return `bm_${randomBytes(24).toString("base64url")}`;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function iso(date: Date): string {
  return date.toISOString();
}

function asText(value: unknown): string | undefined {
  return value === undefined || value === null ? undefined : String(value);
}

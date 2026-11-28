import { z } from "zod";
import type { Amount } from "@/domain/money";
import type { Quote } from "@/domain/quote";

// ── Mandato ────────────────────────────────────────────────────────────────

const decimalString = z
  .string()
  .regex(/^\d+(\.\d+)?$/, 'Debe ser un número decimal en texto, por ejemplo "1500000".');

/** Operaciones que un mandato puede habilitar en `scope`. */
export const SCOPE_KINDS = ["conversion", "payment", "yield_deposit", "yield_withdraw"] as const;
export type ScopeKind = (typeof SCOPE_KINDS)[number];

export const obligationSchema = z.object({
  recipient: z.string().min(1),
  /** Tope del pago en moneda base. También es el tope de lo que se le paga en el mes. */
  max_amount: decimalString,
  day_of_month: z.int().min(1).max(31),
  window_days: z.int().min(0).max(14),
});

export const mandateRulesSchema = z.object({
  scope: z.array(z.enum(SCOPE_KINDS)).min(1),
  /** En moneda base. Por día = día local de la cuenta. */
  auto_limit: z.object({
    outbound_per_operation: decimalString,
    outbound_per_day: decimalString,
  }),
  /** En moneda base. Mes = mes local de la cuenta. */
  hard_limit: z.object({ outbound_per_month: decimalString }),
  obligations: z.array(obligationSchema).default([]),
  reserve: z.object({ days_of_fixed_expenses: z.int().min(0).max(365) }),
  /** Fracción: "0.03" = 3 %. */
  spread_max: decimalString.refine((v) => Number(v) <= 1, "spread_max es una fracción: 0.03 = 3 %."),
  expires_at: z.iso.datetime({ offset: true }).nullable().default(null),
});

export type MandateRules = z.infer<typeof mandateRulesSchema>;
export type Obligation = z.infer<typeof obligationSchema>;

export type TemplateId = "freelancer" | "escudo" | "boveda";
export type MandateStatus = "active" | "superseded" | "revoked";

export type Mandate = {
  id: string;
  version: number;
  template: TemplateId;
  status: MandateStatus;
  rules: MandateRules;
};

// ── Propuestas ─────────────────────────────────────────────────────────────

export type PaymentProposal = {
  kind: "payment";
  params: { to: string; amount: Amount; currency: string };
  /** Equivalente en moneda base al evaluar (precio medio). */
  amountBase: Amount;
};

export type ConversionProposal = {
  kind: "conversion";
  params: { from: string; to: string; amount: Amount };
  amountBase: Amount;
};

export type YieldProposal = {
  kind: "yield_deposit" | "yield_withdraw";
  params: { currency: string; amount: Amount };
  amountBase: Amount;
};

export type MandateChangeProposal = {
  kind: "mandate_change";
  params: { rules: MandateRules };
};

export type Proposal = PaymentProposal | ConversionProposal | YieldProposal | MandateChangeProposal;

export const OPERATION_KINDS = [
  "conversion",
  "payment",
  "yield_deposit",
  "yield_withdraw",
  "mandate_change",
  "income",
  "card_charge",
  "card_freeze",
  "card_unfreeze",
  "subscription_add",
  "subscription_cancel",
  "subscription_price_change",
] as const;
export type OperationKind = (typeof OPERATION_KINDS)[number];

export const OPERATION_CLASSES = ["internal", "outbound", "inbound", "mandate", "card", "brake"] as const;
export type OperationClass = (typeof OPERATION_CLASSES)[number];

/**
 * internal: entre saldos propios. outbound: la plata sale a otros. inbound: cobros que llegan.
 * mandate: cambia lo que el agente tiene permitido (siempre con firma). card: cobro con tarjeta.
 * brake: congelar o descongelar la tarjeta.
 */
export function classOf(kind: OperationKind): OperationClass {
  switch (kind) {
    case "payment":
      return "outbound";
    case "income":
      return "inbound";
    case "mandate_change":
    case "subscription_add":
    case "subscription_cancel":
    case "subscription_price_change":
      return "mandate";
    case "card_charge":
      return "card";
    case "card_freeze":
    case "card_unfreeze":
      return "brake";
    case "conversion":
    case "yield_deposit":
    case "yield_withdraw":
      return "internal";
  }
}

// ── Contexto y veredicto ───────────────────────────────────────────────────

export type Bucket = "available" | "yield";
export type Balance = { currency: string; bucket: Bucket; amount: Amount };

export type EvaluationContext = {
  now: Date;
  timezone: string;
  /** Moneda en la que están los límites y la reserva (COLt en la demo). */
  baseCurrency: string;
  /** Belotags permitidos. Solo la persona edita esta lista. */
  recipients: string[];
  balances: Balance[];
  /** Salidas `executed` del día local, en moneda base. */
  outboundToday: Amount;
  /** Salidas `executed` del mes local, en moneda base. */
  outboundThisMonth: Amount;
  /**
   * Salidas `executed` del mes local por destinatario (belotag → monto base).
   * Evita que una obligación se pague dos veces de forma automática.
   */
  outboundToRecipientThisMonth?: Record<string, Amount>;
  /** Cotización ya pedida, obligatoria si la propuesta es una conversión. */
  quote?: Quote;
  /**
   * Gastos fijos mensuales de la persona/cuenta, en moneda base. Define la reserva.
   * No se calcula con las obligaciones del mandato: lo entrega quien arma el contexto.
   */
  monthlyFixedExpenses: Amount;
};

export type Verdict = "auto" | "needs_approval" | "blocked";

export type VerdictCode =
  | "invalid_proposal"
  | "mandate_revoked"
  | "mandate_expired"
  | "out_of_scope"
  | "unknown_recipient"
  | "missing_quote"
  | "spread_too_high"
  | "monthly_hard_limit"
  | "exceeds_surplus"
  | "insufficient_funds"
  | "outbound_requires_approval"
  | "obligation_within_limits"
  | "within_auto_limit"
  | "above_auto_limit"
  | "internal_within_mandate"
  | "mandate_change_requires_signature"
  | "approved_by_person"
  // Cobros con tarjeta (evaluateCardCharge)
  | "card_frozen"
  | "cardholder_purchase"
  | "subscription_cancelled"
  | "subscription_price_increase"
  | "subscription_within_amount"
  | "unknown_recurring_merchant";

export type EvaluationMode = "propose" | "approved";

export type EvaluateInput = {
  proposal: Proposal;
  mandate: Mandate;
  context: EvaluationContext;
  /** `approved`: revalidación al aprobar; solo corre los chequeos 1 a 8. */
  mode: EvaluationMode;
};

export type Evaluation = {
  verdict: Verdict;
  code: VerdictCode;
  /**
   * Número de la regla que decidió (tablas de docs/arquitectura.md §5).
   * 0 = chequeo previo fuera de la tabla (monto inválido; saldo en cobros con tarjeta).
   * null = la decidió la firma de la persona.
   */
  rule: number | null;
  /** Datos para la explicación: límite, valor real, etc. Montos en texto. */
  detail: Record<string, string | number | null>;
};

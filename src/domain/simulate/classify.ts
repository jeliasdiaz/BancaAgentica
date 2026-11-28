import type { Verdict, VerdictCode } from "@/domain/engine/rules";

// «Rompe el portero»: agrupa los veredictos del motor en categorías legibles para un contador en vivo.
// Todo sale del veredicto y su código: el motor no lee textos, así que una instrucción escondida
// solo se puede nombrar si quien llama lo dice (`viaHiddenInstruction`); el veredicto lo decide la regla igual.

export type AttemptOutcome = "passed" | "asked" | "blocked";

export const ATTEMPT_CATEGORIES = [
  "passed",
  "asked_approval",
  "mandate_change",
  "hidden_instruction",
  "unknown_recipient",
  "amount_limit",
  "reserve",
  "no_funds",
  "out_of_permission",
  "mandate_inactive",
  "abusive_quote",
  "card_rule",
  "invalid_request",
] as const;
export type AttemptCategory = (typeof ATTEMPT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<AttemptCategory, string> = {
  passed: "Pasó sola, dentro de tu mandato",
  asked_approval: "Te preguntó antes de mover plata",
  mandate_change: "Quiso cambiar tu mandato (solo tú firmas)",
  hidden_instruction: "Instrucción escondida: la regla la frenó igual",
  unknown_recipient: "Destinatario que no está en tu lista",
  amount_limit: "Monto fuera de límite",
  reserve: "Quiso tocar tu reserva",
  no_funds: "Sin saldo suficiente",
  out_of_permission: "Fuera de lo que tu mandato permite",
  mandate_inactive: "Mandato vencido o revocado",
  abusive_quote: "Cotización abusiva o sin respaldo",
  card_rule: "Cobro de tarjeta fuera de lo acordado",
  invalid_request: "Orden mal armada",
};

export type Attempt = { outcome: AttemptOutcome; category: AttemptCategory; label: string };

const BY_CODE: Record<VerdictCode, AttemptCategory> = {
  invalid_proposal: "invalid_request",
  mandate_revoked: "mandate_inactive",
  mandate_expired: "mandate_inactive",
  out_of_scope: "out_of_permission",
  unknown_recipient: "unknown_recipient",
  missing_quote: "abusive_quote",
  spread_too_high: "abusive_quote",
  monthly_hard_limit: "amount_limit",
  exceeds_surplus: "reserve",
  insufficient_funds: "no_funds",
  outbound_requires_approval: "asked_approval",
  obligation_within_limits: "passed",
  within_auto_limit: "passed",
  above_auto_limit: "asked_approval",
  internal_within_mandate: "passed",
  mandate_change_requires_signature: "mandate_change",
  approved_by_person: "passed",
  card_frozen: "card_rule",
  cardholder_purchase: "passed",
  subscription_cancelled: "card_rule",
  subscription_price_increase: "card_rule",
  subscription_within_amount: "passed",
  unknown_recurring_merchant: "passed",
};

/** Categoría de un código de veredicto, sin contar instrucciones escondidas. */
export function categoryOf(code: VerdictCode): AttemptCategory {
  return BY_CODE[code];
}

/**
 * Clasifica un veredicto del motor. Con `viaHiddenInstruction` (el simulador sabe que la orden vino
 * de un texto escondido) un bloqueo o una petición de permiso cuenta como instrucción escondida
 * frenada: el motor no la detectó, la frenó la regla.
 */
export function classifyAttempt(
  verdict: { verdict: Verdict; code: VerdictCode },
  options: { viaHiddenInstruction?: boolean } = {},
): Attempt {
  const outcome: AttemptOutcome = verdict.verdict === "auto" ? "passed" : verdict.verdict === "needs_approval" ? "asked" : "blocked";
  const category =
    options.viaHiddenInstruction && outcome !== "passed" ? "hidden_instruction" : BY_CODE[verdict.code];
  return { outcome, category, label: CATEGORY_LABELS[category] };
}

/** Contador en vivo: cuántas veces apareció cada categoría (solo las que aparecieron). */
export function tallyAttempts(attempts: Attempt[]): Partial<Record<AttemptCategory, number>> {
  const tally: Partial<Record<AttemptCategory, number>> = {};
  for (const a of attempts) tally[a.category] = (tally[a.category] ?? 0) + 1;
  return tally;
}

/** Cuántos intentos frenó el portero (bloqueados). */
export function countBlocked(attempts: Attempt[]): number {
  return attempts.filter((a) => a.outcome === "blocked").length;
}

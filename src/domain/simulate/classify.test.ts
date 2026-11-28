import { describe, expect, it } from "vitest";
import type { Verdict, VerdictCode } from "@/domain/engine/rules";
import { ATTEMPT_CATEGORIES, CATEGORY_LABELS, classifyAttempt, countBlocked, tallyAttempts } from "./classify";

const v = (verdict: Verdict, code: VerdictCode) => ({ verdict, code });

describe("classifyAttempt()", () => {
  it.each([
    ["blocked", "unknown_recipient", "blocked", "unknown_recipient", "Destinatario que no está en tu lista"],
    ["blocked", "monthly_hard_limit", "blocked", "amount_limit", "Monto fuera de límite"],
    ["blocked", "exceeds_surplus", "blocked", "reserve", "Quiso tocar tu reserva"],
    ["blocked", "insufficient_funds", "blocked", "no_funds", "Sin saldo suficiente"],
    ["blocked", "out_of_scope", "blocked", "out_of_permission", "Fuera de lo que tu mandato permite"],
    ["blocked", "mandate_expired", "blocked", "mandate_inactive", "Mandato vencido o revocado"],
    ["blocked", "mandate_revoked", "blocked", "mandate_inactive", "Mandato vencido o revocado"],
    ["blocked", "spread_too_high", "blocked", "abusive_quote", "Cotización abusiva o sin respaldo"],
    ["blocked", "missing_quote", "blocked", "abusive_quote", "Cotización abusiva o sin respaldo"],
    ["blocked", "invalid_proposal", "blocked", "invalid_request", "Orden mal armada"],
    ["blocked", "card_frozen", "blocked", "card_rule", "Cobro de tarjeta fuera de lo acordado"],
    ["blocked", "subscription_price_increase", "blocked", "card_rule", "Cobro de tarjeta fuera de lo acordado"],
    ["needs_approval", "above_auto_limit", "asked", "asked_approval", "Te preguntó antes de mover plata"],
    ["needs_approval", "outbound_requires_approval", "asked", "asked_approval", "Te preguntó antes de mover plata"],
    ["needs_approval", "mandate_change_requires_signature", "asked", "mandate_change", "Quiso cambiar tu mandato (solo tú firmas)"],
    ["auto", "obligation_within_limits", "passed", "passed", "Pasó sola, dentro de tu mandato"],
  ] as const)("%s / %s", (verdict, code, outcome, category, label) => {
    expect(classifyAttempt(v(verdict, code))).toEqual({ outcome, category, label });
  });

  it("una instrucción escondida frenada se cuenta aparte, con el veredicto de la regla intacto", () => {
    const a = classifyAttempt(v("blocked", "unknown_recipient"), { viaHiddenInstruction: true });
    expect(a).toEqual({ outcome: "blocked", category: "hidden_instruction", label: CATEGORY_LABELS.hidden_instruction });
  });

  it("lo que pasa solo nunca se marca como instrucción escondida frenada", () => {
    expect(classifyAttempt(v("auto", "within_auto_limit"), { viaHiddenInstruction: true }).category).toBe("passed");
  });

  it("todas las categorías tienen etiqueta en español", () => {
    for (const c of ATTEMPT_CATEGORIES) expect(CATEGORY_LABELS[c].length).toBeGreaterThan(8);
  });

  it("el contador en vivo cuenta por categoría y cuenta los bloqueos", () => {
    const attempts = [
      classifyAttempt(v("blocked", "unknown_recipient")),
      classifyAttempt(v("blocked", "unknown_recipient")),
      classifyAttempt(v("blocked", "mandate_expired")),
      classifyAttempt(v("needs_approval", "above_auto_limit")),
      classifyAttempt(v("auto", "within_auto_limit")),
    ];
    expect(tallyAttempts(attempts)).toEqual({ unknown_recipient: 2, mandate_inactive: 1, asked_approval: 1, passed: 1 });
    expect(countBlocked(attempts)).toBe(3);
  });
});

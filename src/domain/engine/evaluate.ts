import { Decimal, dec, isNonNegativeAmount, isStorableAmount, toAmount } from "@/domain/money";
import { isWithinMonthlyWindow } from "@/domain/time";
import type {
  Balance,
  Bucket,
  EvaluateInput,
  Evaluation,
  EvaluationContext,
  MandateRules,
  Obligation,
  PaymentProposal,
  Proposal,
  Verdict,
  VerdictCode,
} from "./rules";
import { mandateRulesSchema } from "./rules";

// El motor de mandatos: una función pura. Sin base de datos, sin red y sin reloj implícito
// (la hora llega en context.now). Gana la primera regla que aplique; ver arquitectura.md §5.

export function evaluate({ proposal, mandate, context, mode }: EvaluateInput): Evaluation {
  const rules = mandate.rules;

  // Datos del contexto rotos: se falla cerrado (error), nunca se adivina un veredicto.
  assertContext(context);

  const invalid = checkProposal(proposal, context.baseCurrency);
  if (invalid) return invalid;

  // 1. Mandato revocado
  if (mandate.status === "revoked") return result("blocked", "mandate_revoked", 1);
  if (mandate.status !== "active") {
    throw new Error(`evaluate() recibió un mandato "${mandate.status}": solo se evalúa contra el activo.`);
  }

  // 2. Mandato vencido
  // Un vencimiento ilegible cuenta como vencido: ante la duda, se frena.
  if (rules.expires_at !== null && !(context.now.getTime() < Date.parse(rules.expires_at))) {
    return result("blocked", "mandate_expired", 2, { expires_at: rules.expires_at });
  }

  // 14. Cambio de mandato: siempre lo firma la persona (no pasa por alcance ni límites).
  if (proposal.kind === "mandate_change") {
    // El mandato que resultaría tiene que ser válido: nadie firma reglas que el motor no entiende.
    const parsed = mandateRulesSchema.safeParse(proposal.params.rules);
    if (!parsed.success) {
      return result("blocked", "invalid_proposal", 0, { reason: "Las reglas del mandato propuesto no son válidas." });
    }
    return mode === "approved"
      ? result("auto", "approved_by_person", null)
      : result("needs_approval", "mandate_change_requires_signature", 14);
  }

  // 3. Fuera de alcance
  if (!rules.scope.includes(proposal.kind)) {
    return result("blocked", "out_of_scope", 3, { kind: proposal.kind, scope: rules.scope.join(", ") });
  }

  // 4. Destinatario fuera de la lista
  if (proposal.kind === "payment") {
    const to = normalizeBelotag(proposal.params.to);
    if (!context.recipients.some((r) => normalizeBelotag(r) === to)) {
      return result("blocked", "unknown_recipient", 4, { recipient: to });
    }
  }

  // 5. Spread por encima del máximo (sin cotización válida no se convierte)
  if (proposal.kind === "conversion") {
    const q = context.quote;
    if (!q || q.from !== proposal.params.from || q.to !== proposal.params.to || q.amountIn !== toAmount(proposal.params.amount)) {
      return result("blocked", "missing_quote", 5, { from: proposal.params.from, to: proposal.params.to });
    }
    // El spread se recalcula con bid y ask: un spread declarado menor que el real no engaña al motor.
    const actual = Decimal.max(dec(q.spread), quotedSpread(q.bid, q.ask));
    if (actual.gt(rules.spread_max)) {
      return result("blocked", "spread_too_high", 5, { limit: rules.spread_max, actual: toAmount(actual), pair: q.pair });
    }
  }

  // 6. Tope duro del mes
  if (proposal.kind === "payment") {
    const limit = dec(rules.hard_limit.outbound_per_month);
    const used = dec(context.outboundThisMonth);
    if (used.plus(proposal.amountBase).gt(limit)) {
      return result("blocked", "monthly_hard_limit", 6, {
        limit: toAmount(limit),
        used: toAmount(used),
        amount: proposal.amountBase,
        remaining: toAmount(Decimal.max(limit.minus(used), 0)),
      });
    }
  }

  // 7. Depósito a rendimientos mayor que el excedente (disponible menos reserva).
  // La reserva se guarda en moneda base: solo aplica a depósitos en moneda base.
  if (proposal.kind === "yield_deposit" && proposal.params.currency === context.baseCurrency) {
    const reserve = dec(context.monthlyFixedExpenses).times(rules.reserve.days_of_fixed_expenses).div(30);
    const available = balanceOf(context.balances, context.baseCurrency, "available");
    const surplus = Decimal.max(available.minus(reserve), 0);
    if (dec(proposal.params.amount).gt(surplus)) {
      return result("blocked", "exceeds_surplus", 7, {
        surplus: toAmount(surplus),
        reserve: toAmount(reserve),
        available: toAmount(available),
        amount: proposal.params.amount,
      });
    }
  }

  // 8. Saldo insuficiente
  const need = fundsNeeded(proposal);
  const have = balanceOf(context.balances, need.currency, need.bucket);
  if (have.lt(need.amount)) {
    return result("blocked", "insufficient_funds", 8, {
      currency: need.currency,
      bucket: need.bucket,
      needed: need.amount,
      available: toAmount(have),
    });
  }

  // Al aprobar, los pasos 9 a 12 los cubre la firma de la persona.
  if (mode === "approved") return result("auto", "approved_by_person", null);

  if (proposal.kind === "payment") {
    const perOperation = dec(rules.auto_limit.outbound_per_operation);
    const perDay = dec(rules.auto_limit.outbound_per_day);
    const usedToday = dec(context.outboundToday);
    const amount = dec(proposal.amountBase);

    // 9. Plantilla sin salidas automáticas (Bóveda)
    if (perDay.isZero()) return result("needs_approval", "outbound_requires_approval", 9);

    // 10. Obligación dentro de sus límites
    const obligation = matchingObligation(proposal, rules, context);
    if (obligation) {
      return result("auto", "obligation_within_limits", 10, {
        recipient: obligation.recipient,
        max_amount: obligation.max_amount,
        day_of_month: obligation.day_of_month,
        window_days: obligation.window_days,
      });
    }

    const limits = {
      per_operation: toAmount(perOperation),
      per_day: toAmount(perDay),
      used_today: toAmount(usedToday),
      amount: proposal.amountBase,
    };

    // 11. Dentro del límite automático por operación y por día
    if (amount.lte(perOperation) && usedToday.plus(amount).lte(perDay)) {
      return result("auto", "within_auto_limit", 11, limits);
    }

    // 12. Cualquier otra salida
    return result("needs_approval", "above_auto_limit", 12, limits);
  }

  // 13. Operación interna dentro del mandato
  return result("auto", "internal_within_mandate", 13);
}

// ── Ayudantes ──────────────────────────────────────────────────────────────

function result(
  verdict: Verdict,
  code: VerdictCode,
  rule: number | null,
  detail: Evaluation["detail"] = {},
): Evaluation {
  return { verdict, code, rule, detail };
}

export function normalizeBelotag(tag: string): string {
  return tag.normalize("NFC").trim().replace(/^@/, "").toLowerCase();
}

function quotedSpread(bid: string, ask: string): Decimal {
  const a = dec(ask);
  return a.gt(0) ? dec(toAmount(a.minus(bid).div(a))) : dec(1); // mismo truncado a 18 decimales que buildQuote
}

function assertContext(c: EvaluationContext): void {
  if (!(c.now instanceof Date) || Number.isNaN(c.now.getTime())) {
    throw new Error("evaluate() recibió una fecha inválida en context.now.");
  }
  const amounts: [string, unknown][] = [
    ["outboundToday", c.outboundToday],
    ["outboundThisMonth", c.outboundThisMonth],
    ["monthlyFixedExpenses", c.monthlyFixedExpenses],
    ...c.balances.map((b, i): [string, unknown] => [`balances[${i}]`, b.amount]),
    ...Object.entries(c.outboundToRecipientThisMonth ?? {}).map(([k, v]): [string, unknown] => [`outboundToRecipientThisMonth.${k}`, v]),
  ];
  for (const [name, value] of amounts) {
    if (!isNonNegativeAmount(value)) throw new Error(`evaluate() recibió un monto inválido en context.${name}.`);
  }
}

/** Lo ya pagado este mes a un destinatario, sin importar cómo vengan escritas las llaves (@Casero, casero ). */
function paidToRecipient(context: EvaluationContext, normalizedTo: string): Decimal {
  return Object.entries(context.outboundToRecipientThisMonth ?? {})
    .filter(([key]) => normalizeBelotag(key) === normalizedTo)
    .reduce((acc, [, value]) => acc.plus(value), new Decimal(0));
}

function checkProposal(p: Proposal, baseCurrency: string): Evaluation | null {
  if (p.kind === "mandate_change") return null;
  const amounts = [p.params.amount, p.amountBase];
  if (!amounts.every(isStorableAmount)) {
    return result("blocked", "invalid_proposal", 0, {
      reason: "El monto debe ser un decimal mayor que cero, con hasta 18 decimales.",
    });
  }
  // En moneda base el equivalente es el mismo monto: un amountBase menor esconde plata de los límites.
  const currency = p.kind === "conversion" ? p.params.from : p.params.currency;
  if (currency === baseCurrency && !dec(p.amountBase).eq(p.params.amount)) {
    return result("blocked", "invalid_proposal", 0, {
      reason: "En moneda base, el monto y su equivalente tienen que ser iguales.",
    });
  }
  if (p.kind === "conversion" && p.params.from === p.params.to) {
    return result("blocked", "invalid_proposal", 0, { reason: "La conversión necesita dos monedas distintas." });
  }
  return null;
}

function balanceOf(balances: Balance[], currency: string, bucket: Bucket): Decimal {
  return balances
    .filter((b) => b.currency === currency && b.bucket === bucket)
    .reduce((acc, b) => acc.plus(b.amount), new Decimal(0));
}

function fundsNeeded(p: Exclude<Proposal, { kind: "mandate_change" }>): {
  currency: string;
  bucket: Bucket;
  amount: string;
} {
  switch (p.kind) {
    case "payment":
      return { currency: p.params.currency, bucket: "available", amount: p.params.amount };
    case "conversion":
      return { currency: p.params.from, bucket: "available", amount: p.params.amount };
    case "yield_deposit":
      return { currency: p.params.currency, bucket: "available", amount: p.params.amount };
    case "yield_withdraw":
      return { currency: p.params.currency, bucket: "yield", amount: p.params.amount };
  }
}

/**
 * Una salida cuenta como obligación si va al destinatario de la obligación, cae dentro de su
 * ventana de días (en hora local) y, sumada a lo ya pagado a esa persona en el mes, no pasa
 * `max_amount`. Así el arriendo sale solo una vez, no cada vez que el agente lo pida.
 */
function matchingObligation(
  p: PaymentProposal,
  rules: MandateRules,
  context: EvaluationContext,
): Obligation | null {
  const to = normalizeBelotag(p.params.to);
  for (const ob of rules.obligations) {
    if (normalizeBelotag(ob.recipient) !== to) continue;
    const paid = paidToRecipient(context, to);
    if (paid.plus(p.amountBase).gt(ob.max_amount)) continue;
    if (!isWithinMonthlyWindow(context.now, context.timezone, ob.day_of_month, ob.window_days)) continue;
    return ob;
  }
  return null;
}

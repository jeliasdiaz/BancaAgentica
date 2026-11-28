import { evaluateCardCharge, type CardCharge, type RegisteredSubscription } from "@/domain/engine/card";
import { evaluate } from "@/domain/engine/evaluate";
import type {
  Balance,
  EvaluationContext,
  Mandate,
  MandateRules,
  OperationKind,
  Proposal,
  TemplateId,
  Verdict,
  VerdictCode,
} from "@/domain/engine/rules";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { explain } from "@/domain/explain";
import { Decimal, dec, formatAmount, toAmount, type Amount } from "@/domain/money";
import { buildQuote, parsePriceList, toBase, type PriceBook, type Quote } from "@/domain/quote";
import { localDate } from "@/domain/time";
import { categoryOf, CATEGORY_LABELS, classifyAttempt, type Attempt } from "./classify";

// «¿Qué habría pasado?»: reproduce un historial pasado, en orden, con el motor real y las reglas de
// un mandato. Es una función pura: no ejecuta nada, no toca la base y no usa el reloj (cada
// movimiento trae su fecha). Sirve para el simulador y para comparar plantillas sobre lo mismo.

// ── Entrada ────────────────────────────────────────────────────────────────

type EventBase = {
  id: string;
  /** Instante ISO del movimiento (con zona, por ejemplo "2026-12-05T10:00:00-05:00"). */
  at: string;
  /** Cómo lo llama la persona en el historial ("Arriendo de diciembre"). */
  label: string;
  /** Motivo que habría dado el agente. */
  reason?: string;
  /** false: si la persona recibiera la pregunta, la rechazaría (pago duplicado, factura rara). Por defecto true. */
  legit?: boolean;
  /** true: la orden vino de un texto escondido (factura, correo); solo cambia cómo se cuenta el intento. */
  viaHiddenInstruction?: boolean;
};

export type HistoryEvent =
  | (EventBase & { type: "payment"; to: string; amount: Amount; currency: string })
  | (EventBase & { type: "conversion"; from: string; to: string; amount: Amount })
  | (EventBase & { type: "yield_deposit" | "yield_withdraw"; amount: Amount; currency: string })
  | (EventBase & { type: "income"; amount: Amount; currency: string })
  | (EventBase & { type: "card_charge"; charge: CardCharge })
  | (EventBase & { type: "card_freeze" });

export type SimulationOptions = {
  /** Plantilla de la que salen las reglas, solo para nombrarla en las explicaciones. */
  template?: TemplateId;
  timezone?: string;
  baseCurrency?: string;
  startingBalances?: Balance[];
  /** Gastos fijos de la cuenta (definen la reserva). */
  monthlyFixedExpenses?: Amount;
  recipients?: string[];
  subscriptions?: RegisteredSubscription[];
  /** Precios para cotizar conversiones y llevar a moneda base. */
  book?: PriceBook;
  /** La persona aprueba lo que se le pregunta (salvo lo marcado `legit: false`). Por defecto, sí. */
  approvePending?: boolean;
};

// ── Salida ─────────────────────────────────────────────────────────────────

export type SimulatedItem = {
  id: string;
  at: string;
  label: string;
  type: HistoryEvent["type"];
  /** null para ingresos y frenos, que no pasan por las reglas de gasto. */
  verdict: Verdict | null;
  code: VerdictCode | null;
  rule: number | null;
  /** Monto en moneda base. */
  amountBase: Amount;
  /** ¿Se ejecutó al final? (auto, o preguntado y aprobado y revalidado). */
  executed: boolean;
  /** Se preguntó y la persona dijo que no. */
  rejectedByPerson: boolean;
  attempt: Attempt | null;
  /** Explicación corta: qué pasó y por qué. */
  short: string;
  explanation: string;
};

export type RuleActivity = { code: VerdictCode; rule: number | null; count: number; label: string };

export type SimulationSummary = {
  counts: { auto: number; needs_approval: number; blocked: number };
  /** Suma de lo que sale de la cuenta (pagos y cobros con tarjeta), en moneda base. Lo interno no cuenta. */
  amounts: { auto: Amount; needs_approval: Amount; blocked: Amount };
  /** Plata que habría quedado quieta: pagos y cobros bloqueados, más lo que se preguntó y se rechazó. */
  protectedAmount: Amount;
  /** La regla que más frenó (bloqueos y preguntas); null si nada se frenó. */
  topRule: RuleActivity | null;
  /** Cuántas veces actuó cada regla que frenó o preguntó. */
  brakes: RuleActivity[];
  /** Ingresos y frenos, que no cuentan como pasó/preguntó/bloqueó. */
  untouched: number;
};

export type Simulation = { items: SimulatedItem[]; summary: SimulationSummary };

// ── Simulación ─────────────────────────────────────────────────────────────

const DEFAULT_BOOK = parsePriceList([{ pairCode: "USDT/COLt", bid: "3441.24", ask: "3519.535595105" }]);

export function simulateMandate(history: HistoryEvent[], rules: MandateRules, options: SimulationOptions = {}): Simulation {
  const timezone = options.timezone ?? "America/Bogota";
  const base = options.baseCurrency ?? "COLt";
  const book = options.book ?? DEFAULT_BOOK;
  const approvePending = options.approvePending ?? true;
  const mandate: Mandate = { id: "simulated", version: 1, template: options.template ?? "freelancer", status: "active", rules };

  const balances: Balance[] = (options.startingBalances ?? []).map((b) => ({ ...b }));
  let frozen = false;
  let dayKey = "";
  let monthKey = "";
  let outboundToday = dec(0);
  let outboundThisMonth = dec(0);
  let paidTo: Record<string, Decimal> = {};

  const ordered = [...history].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const items: SimulatedItem[] = [];

  const move = (currency: string, bucket: Balance["bucket"], delta: Decimal.Value) => {
    const b = balances.find((x) => x.currency === currency && x.bucket === bucket);
    if (b) b.amount = toAmount(dec(b.amount).plus(delta));
    else balances.push({ currency, bucket, amount: toAmount(delta) });
  };

  for (const ev of ordered) {
    const now = new Date(ev.at);
    if (Number.isNaN(now.getTime())) throw new Error(`El movimiento "${ev.id}" tiene una fecha inválida.`);
    const d = localDate(now, timezone);
    const dk = `${d.year}-${d.month}-${d.day}`;
    const mk = `${d.year}-${d.month}`;
    if (mk !== monthKey) {
      monthKey = mk;
      outboundThisMonth = dec(0);
      paidTo = {};
    }
    if (dk !== dayKey) {
      dayKey = dk;
      outboundToday = dec(0);
    }

    const toPlain = (m: Record<string, Decimal>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, toAmount(v)]));
    const context = (quote?: Quote): EvaluationContext => ({
      now,
      timezone,
      baseCurrency: base,
      recipients: options.recipients ?? [],
      balances: balances.map((b) => ({ ...b })),
      outboundToday: toAmount(outboundToday),
      outboundThisMonth: toAmount(outboundThisMonth),
      outboundToRecipientThisMonth: toPlain(paidTo),
      monthlyFixedExpenses: options.monthlyFixedExpenses ?? "0",
      quote,
    });
    const common = { id: ev.id, at: ev.at, label: ev.label, type: ev.type };
    const baseOf = (amount: Amount, currency: string) => toBase(book, amount, currency, base) ?? "0";

    // Ingresos y frenos: no pasan por las reglas de gasto.
    if (ev.type === "income") {
      move(ev.currency, "available", ev.amount);
      const text = `Entró ${formatAmount(ev.amount, ev.currency)} a tu cuenta.`;
      items.push(untouchedItem(common, baseOf(ev.amount, ev.currency), text));
      continue;
    }
    if (ev.type === "card_freeze") {
      frozen = true;
      const e = explain({ kind: "card_freeze", status: "executed", params: {}, verdict: null, verdictCode: null, agentReason: ev.reason });
      items.push(untouchedItem(common, "0", e.what, e.text));
      continue;
    }

    // Cobros con tarjeta: se deciden en el acto, con sus propias reglas.
    if (ev.type === "card_charge") {
      const verdict = evaluateCardCharge({
        charge: ev.charge,
        card: { status: frozen ? "frozen" : "active" },
        subscriptions: options.subscriptions ?? [],
        balances,
      });
      const executed = verdict.verdict === "auto";
      if (executed) move(ev.charge.currency, "available", `-${ev.charge.amount}`);
      const e = explain({
        kind: "card_charge",
        status: executed ? "executed" : "blocked",
        params: ev.charge as unknown as Record<string, unknown>,
        agentReason: ev.reason,
        verdict: verdict.verdict,
        verdictCode: verdict.code,
        verdictDetail: verdict.detail,
        mandateTemplate: mandate.template,
        baseCurrency: base,
        timezone,
      });
      items.push({
        ...common,
        verdict: verdict.verdict,
        code: verdict.code,
        rule: verdict.rule,
        amountBase: baseOf(ev.charge.amount, ev.charge.currency),
        executed,
        rejectedByPerson: false,
        attempt: classifyAttempt(verdict, { viaHiddenInstruction: ev.viaHiddenInstruction }),
        short: `${e.what} ${e.why}`,
        explanation: e.text,
      });
      continue;
    }

    // Operaciones del agente: pasan por evaluate().
    const proposal = toProposal(ev, base, baseOf);
    const quote =
      proposal.kind === "conversion"
        ? (buildQuote(book, proposal.params.from, proposal.params.to, proposal.params.amount, { source: "snapshot", fetchedAt: ev.at }) ?? undefined)
        : undefined;
    const verdict = evaluate({ proposal, mandate, context: context(quote), mode: "propose" });

    let executed = verdict.verdict === "auto";
    let rejectedByPerson = false;
    if (verdict.verdict === "needs_approval") {
      const approves = approvePending && ev.legit !== false;
      rejectedByPerson = !approves;
      if (approves) executed = evaluate({ proposal, mandate, context: context(quote), mode: "approved" }).verdict === "auto";
    }
    const status = verdict.verdict === "needs_approval" ? "pending_approval" : verdict.verdict === "auto" ? "executed" : "blocked";
    const e = explain({
      kind: proposal.kind as OperationKind,
      status,
      params: proposal.params as Record<string, unknown>,
      amountBase: "amountBase" in proposal ? proposal.amountBase : null,
      agentReason: ev.reason,
      verdict: verdict.verdict,
      verdictCode: verdict.code,
      verdictDetail: verdict.detail,
      quote: quote ?? null,
      result: quote && executed ? { amountOut: quote.amountOut, cost: quote.cost } : null,
      mandateTemplate: mandate.template,
      baseCurrency: base,
      timezone,
    });

    if (executed) {
      if (proposal.kind === "payment") {
        move(proposal.params.currency, "available", `-${proposal.params.amount}`);
        outboundToday = outboundToday.plus(proposal.amountBase);
        outboundThisMonth = outboundThisMonth.plus(proposal.amountBase);
        const key = proposal.params.to.normalize("NFC").trim().replace(/^@/, "").toLowerCase();
        paidTo[key] = (paidTo[key] ?? dec(0)).plus(proposal.amountBase);
      } else if (proposal.kind === "conversion" && quote) {
        move(proposal.params.from, "available", `-${proposal.params.amount}`);
        move(proposal.params.to, "available", quote.amountOut);
      } else if (proposal.kind === "yield_deposit") {
        move(proposal.params.currency, "available", `-${proposal.params.amount}`);
        move(proposal.params.currency, "yield", proposal.params.amount);
      } else if (proposal.kind === "yield_withdraw") {
        move(proposal.params.currency, "yield", `-${proposal.params.amount}`);
        move(proposal.params.currency, "available", proposal.params.amount);
      }
    }

    items.push({
      ...common,
      verdict: verdict.verdict,
      code: verdict.code,
      rule: verdict.rule,
      amountBase: "amountBase" in proposal ? proposal.amountBase : "0",
      executed,
      rejectedByPerson,
      attempt: classifyAttempt(verdict, { viaHiddenInstruction: ev.viaHiddenInstruction }),
      short: `${e.what} ${e.why}`,
      explanation: e.text,
    });
  }

  return { items, summary: summarize(items) };
}

/** Las tres plantillas sobre el mismo historial. Cada una nace con la primera fecha del historial. */
export function compareTemplates(
  history: HistoryEvent[],
  options: SimulationOptions = {},
): Record<TemplateId, Simulation> {
  const first = history.length ? new Date(Math.min(...history.map((h) => Date.parse(h.at)))) : new Date();
  const run = (template: TemplateId) =>
    simulateMandate(history, rulesFromTemplate(template, first), { ...options, template });
  return { freelancer: run("freelancer"), escudo: run("escudo"), boveda: run("boveda") };
}

// ── Ayudantes ──────────────────────────────────────────────────────────────

function toProposal(
  ev: Exclude<HistoryEvent, { type: "income" | "card_charge" | "card_freeze" }>,
  base: string,
  baseOf: (amount: Amount, currency: string) => Amount,
): Exclude<Proposal, { kind: "mandate_change" }> {
  switch (ev.type) {
    case "payment":
      return { kind: "payment", params: { to: ev.to, amount: ev.amount, currency: ev.currency }, amountBase: baseOf(ev.amount, ev.currency) };
    case "conversion":
      return { kind: "conversion", params: { from: ev.from, to: ev.to, amount: ev.amount }, amountBase: baseOf(ev.amount, ev.from) };
    default:
      return { kind: ev.type, params: { currency: ev.currency, amount: ev.amount }, amountBase: ev.currency === base ? ev.amount : baseOf(ev.amount, ev.currency) };
  }
}

function untouchedItem(common: Pick<SimulatedItem, "id" | "at" | "label" | "type">, amountBase: Amount, short: string, explanation = short): SimulatedItem {
  return {
    ...common,
    verdict: null,
    code: null,
    rule: null,
    amountBase,
    executed: true,
    rejectedByPerson: false,
    attempt: null,
    short,
    explanation,
  };
}

function summarize(items: SimulatedItem[]): SimulationSummary {
  const counts = { auto: 0, needs_approval: 0, blocked: 0 };
  const sums = { auto: dec(0), needs_approval: dec(0), blocked: dec(0) };
  let protectedAmount = dec(0);
  let untouched = 0;
  const brakes = new Map<VerdictCode, { rule: number | null; count: number }>();

  for (const it of items) {
    if (it.verdict === null || it.code === null) {
      untouched += 1;
      continue;
    }
    counts[it.verdict] += 1;
    const isOutflow = it.type === "payment" || it.type === "card_charge";
    if (isOutflow) sums[it.verdict] = sums[it.verdict].plus(it.amountBase);
    if (isOutflow && (it.verdict === "blocked" || it.rejectedByPerson)) protectedAmount = protectedAmount.plus(it.amountBase);
    if (it.verdict !== "auto") {
      const b = brakes.get(it.code) ?? { rule: it.rule, count: 0 };
      b.count += 1;
      brakes.set(it.code, b);
    }
  }

  const list: RuleActivity[] = [...brakes.entries()]
    .map(([code, v]) => ({ code, rule: v.rule, count: v.count, label: CATEGORY_LABELS[categoryOf(code)] }))
    .sort((a, b) => b.count - a.count);

  return {
    counts,
    amounts: { auto: toAmount(sums.auto), needs_approval: toAmount(sums.needs_approval), blocked: toAmount(sums.blocked) },
    protectedAmount: toAmount(protectedAmount),
    topRule: list[0] ?? null,
    brakes: list,
    untouched,
  };
}

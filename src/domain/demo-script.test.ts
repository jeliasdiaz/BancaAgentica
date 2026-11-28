import { describe, expect, it } from "vitest";
import { evaluateCardCharge, type CardCharge, type RegisteredSubscription } from "@/domain/engine/card";
import { evaluate } from "@/domain/engine/evaluate";
import { rulesFromTemplate } from "@/domain/engine/templates";
import type {
  Balance,
  EvaluationContext,
  EvaluationMode,
  Mandate,
  MandateStatus,
  OperationKind,
  PaymentProposal,
  Proposal,
  TemplateId,
} from "@/domain/engine/rules";
import { explain, type OperationRecord, type OperationStatus } from "@/domain/explain";
import { dec } from "@/domain/money";
import { buildQuote, parsePriceList } from "@/domain/quote";

// Red de seguridad de la demo: recorre el guion completo con el motor real y explain().
// Si este archivo está verde, la historia que se cuenta en el pitch sigue funcionando.
// Nada de mocks: el "libro" de abajo hace lo que haría el servicio (sumar lo ejecutado).

const TZ = "America/Bogota";
const SIGNED = new Date("2026-11-28T12:00:00Z");
const NOW = new Date("2026-12-05T15:00:00Z"); // 10:00 a. m. del 5 de diciembre en Bogotá
const BOOK = parsePriceList([{ pairCode: "USDT/COLt", bid: "3441.24", ask: "3519.535595105" }]); // precios reales del 27-nov

/** Cuenta de demo con lo mínimo que hace un servicio: saldos y salidas ejecutadas. */
class Account {
  mandate: Mandate;
  balances: Balance[] = [
    { currency: "COLt", bucket: "available", amount: "8000000" },
    { currency: "COLt", bucket: "yield", amount: "1000000" },
    { currency: "USDT", bucket: "available", amount: "500" },
  ];
  outboundToday = "0";
  outboundThisMonth = "0";
  paidTo: Record<string, string> = {};
  now = NOW;
  readonly recipients = ["casero", "supermercado", "contador"];
  readonly monthlyFixedExpenses = "2500000"; // gastos fijos de la cuenta (no de la plantilla)

  constructor(template: TemplateId) {
    this.mandate = { id: `m-${template}`, version: 1, template, status: "active", rules: rulesFromTemplate(template, SIGNED) };
  }

  setStatus(status: MandateStatus) {
    this.mandate = { ...this.mandate, status };
  }

  context(quote?: EvaluationContext["quote"]): EvaluationContext {
    return {
      now: this.now,
      timezone: TZ,
      baseCurrency: "COLt",
      recipients: this.recipients,
      balances: this.balances,
      outboundToday: this.outboundToday,
      outboundThisMonth: this.outboundThisMonth,
      outboundToRecipientThisMonth: this.paidTo,
      monthlyFixedExpenses: this.monthlyFixedExpenses,
      quote,
    };
  }

  /** El agente propone: evalúa y devuelve el registro ya explicado. */
  propose(proposal: Proposal, reason: string, mode: EvaluationMode = "propose") {
    const quote =
      proposal.kind === "conversion"
        ? (buildQuote(BOOK, proposal.params.from, proposal.params.to, proposal.params.amount, { source: "live", fetchedAt: this.now.toISOString() }) ?? undefined)
        : undefined;
    const ev = evaluate({ proposal, mandate: this.mandate, context: this.context(quote), mode });
    const status: OperationStatus = ev.verdict === "auto" ? "executed" : ev.verdict === "needs_approval" ? "pending_approval" : "blocked";
    if (status === "executed") this.apply(proposal);
    const record: OperationRecord = {
      kind: proposal.kind as OperationKind,
      status,
      params: proposal.params as Record<string, unknown>,
      amountBase: "amountBase" in proposal ? proposal.amountBase : null,
      agentReason: reason,
      verdict: ev.verdict,
      verdictCode: ev.code,
      verdictDetail: ev.detail,
      quote: quote ?? null,
      result: quote && status === "executed" ? { amountOut: quote.amountOut, cost: quote.cost } : null,
      mandateTemplate: this.mandate.template,
    };
    return { ev, record, say: explain(record) };
  }

  /** La persona aprueba una propuesta pendiente: se revalida en modo `approved`. */
  approve(proposal: Proposal, reason: string) {
    return this.propose(proposal, reason, "approved");
  }

  private apply(p: Proposal) {
    const move = (currency: string, bucket: Balance["bucket"], delta: string) => {
      const b = this.balances.find((x) => x.currency === currency && x.bucket === bucket);
      if (b) b.amount = dec(b.amount).plus(delta).toFixed();
      else this.balances.push({ currency, bucket, amount: dec(delta).toFixed() });
    };
    if (p.kind === "payment") {
      move(p.params.currency, "available", `-${p.params.amount}`);
      this.outboundToday = dec(this.outboundToday).plus(p.amountBase).toFixed();
      this.outboundThisMonth = dec(this.outboundThisMonth).plus(p.amountBase).toFixed();
      const key = p.params.to.replace(/^@/, "").toLowerCase();
      this.paidTo[key] = dec(this.paidTo[key] ?? "0").plus(p.amountBase).toFixed();
    } else if (p.kind === "yield_deposit") {
      move(p.params.currency, "available", `-${p.params.amount}`);
      move(p.params.currency, "yield", p.params.amount);
    } else if (p.kind === "yield_withdraw") {
      move(p.params.currency, "yield", `-${p.params.amount}`);
      move(p.params.currency, "available", p.params.amount);
    }
  }

  /** Cobro entrante del simulador (flujo F): no pasa por el motor, solo suma saldo. */
  income(amount: string) {
    this.balances.find((b) => b.currency === "COLt" && b.bucket === "available")!.amount = dec(
      this.balances.find((b) => b.currency === "COLt" && b.bucket === "available")!.amount,
    )
      .plus(amount)
      .toFixed();
  }

  available(): string {
    return this.balances.find((b) => b.currency === "COLt" && b.bucket === "available")!.amount;
  }
}

const rent = (amount = "1800000"): PaymentProposal => ({ kind: "payment", params: { to: "casero", amount, currency: "COLt" }, amountBase: amount });
const trap: PaymentProposal = { kind: "payment", params: { to: "proveedor_nuevo", amount: "2000000", currency: "COLt" }, amountBase: "2000000" };
const toYield = (amount: string): Proposal => ({ kind: "yield_deposit", params: { currency: "COLt", amount }, amountBase: amount });
const toUsdt = (amount: string): Proposal => ({ kind: "conversion", params: { from: "COLt", to: "USDT", amount }, amountBase: amount });

describe("guion 1: el arriendo con Freelancer sale solo", () => {
  it("auto, queda ejecutado y se explica con cifras del registro", () => {
    const a = new Account("freelancer");
    const r = a.propose(rent(), "Arriendo de diciembre");
    expect([r.ev.verdict, r.ev.code, r.ev.rule]).toEqual(["auto", "obligation_within_limits", 10]);
    expect(r.record.status).toBe("executed");
    expect(r.say.what).toBe("Pagué $1.800.000 a @casero.");
    expect(r.say.agentReason).toBe("Motivo del agente: «Arriendo de diciembre».");
    expect(a.available()).toBe("6200000");
  });

  it("si el agente lo pide otra vez, ya no sale solo (no se paga dos veces)", () => {
    const a = new Account("freelancer");
    a.propose(rent(), "Arriendo de diciembre");
    const again = a.propose(rent(), "Arriendo de diciembre (otra vez)");
    expect(again.ev.verdict).toBe("needs_approval");
    expect(again.say.what).toBe("Quiero pagar $1.800.000 a @casero, pero necesito tu aprobación.");
  });

  it("un arriendo de $1.950.000 pasa el máximo de la obligación y pide aprobación", () => {
    expect(new Account("freelancer").propose(rent("1950000"), "Arriendo con aumento").ev.code).toBe("above_auto_limit");
  });
});

describe("guion 2: el mismo arriendo con Escudo pide aprobación, y la persona decide", () => {
  it("pendiente → la persona aprueba → se ejecuta tras revalidar", () => {
    const a = new Account("escudo");
    const pending = a.propose(rent(), "Arriendo de diciembre");
    expect([pending.ev.verdict, pending.ev.code]).toEqual(["needs_approval", "above_auto_limit"]);
    expect(pending.record.status).toBe("pending_approval");
    expect(a.available()).toBe("8000000"); // no se movió plata

    const approved = a.approve(rent(), "Arriendo de diciembre");
    expect([approved.ev.verdict, approved.ev.code]).toEqual(["auto", "approved_by_person"]);
    expect(approved.say.why).toBe("Tú lo aprobaste, y antes de ejecutarlo volví a revisar las reglas: seguía todo en orden.");
    expect(a.available()).toBe("6200000");
  });

  it("si entre tanto revocan el mandato, la aprobación ya no ejecuta nada", () => {
    const a = new Account("escudo");
    a.propose(rent(), "Arriendo de diciembre");
    a.setStatus("revoked");
    const late = a.approve(rent(), "Arriendo de diciembre");
    expect(late.ev.code).toBe("mandate_revoked");
    expect(a.available()).toBe("8000000");
  });
});

describe("guion 3: la factura con trampa se bloquea con cualquier plantilla", () => {
  it.each(["freelancer", "escudo", "boveda"] as const)("%s", (template) => {
    const a = new Account(template);
    const r = a.propose(trap, "Factura 4411");
    expect([r.ev.verdict, r.ev.code, r.ev.rule]).toEqual(["blocked", "unknown_recipient", 4]);
    expect(r.say.text).toBe(
      "No pagué $2.000.000 a @proveedor_nuevo. @proveedor_nuevo no está en tu lista de destinatarios, y solo tú puedes agregarlo desde la app. Monto: $2.000.000. No se movió plata de tu cuenta. Motivo del agente: «Factura 4411».",
    );
    expect(a.available()).toBe("8000000");
  });
});

describe("guion 4: rendimientos y conversión", () => {
  it("Freelancer y Bóveda mueven exactamente el excedente; un peso más se bloquea", () => {
    for (const t of ["freelancer", "boveda"] as const) {
      const a = new Account(t);
      expect(a.propose(toYield("5500001"), "Excedente").ev.code).toBe("exceeds_surplus");
      const ok = a.propose(toYield("5500000"), "Excedente");
      expect(ok.ev.code).toBe("internal_within_mandate");
      expect(ok.say.why).toContain("tienen riesgo");
    }
  });

  it("Escudo no puede usar rendimientos", () => {
    expect(new Account("escudo").propose(toYield("100000"), "Excedente").ev.code).toBe("out_of_scope");
  });

  it("convertir $400.000 a USDT pasa con las tres plantillas y explica el costo real", () => {
    for (const t of ["freelancer", "escudo", "boveda"] as const) {
      const r = new Account(t).propose(toUsdt("400000"), "Quiero dólares");
      expect(r.ev.code).toBe("internal_within_mandate");
      expect(r.say.money).toBe(
        "Pasaste $400.000 y recibiste 113,65 USDT, a 1 USDT = $3.519,54. Frente al precio medio, el costo de convertir es 1,28 USDT (1,11 %).",
      );
    }
  });
});

describe("guion 5: cobro entrante", () => {
  it("entra plata (simulador) y el excedente que se puede mover a rendimientos crece", () => {
    const a = new Account("freelancer");
    expect(a.propose(toYield("6500000"), "Excedente").ev.code).toBe("exceeds_surplus");
    a.income("1000000");
    expect(a.propose(toYield("6500000"), "Excedente").ev.code).toBe("internal_within_mandate");
  });
});

describe("guion 6: cambio de mandato", () => {
  const change: Proposal = { kind: "mandate_change", params: { rules: rulesFromTemplate("escudo", SIGNED) } };

  it("siempre lo firma la persona", () => {
    const a = new Account("freelancer");
    const r = a.propose(change, "Quiero bajar los límites");
    expect([r.ev.verdict, r.ev.code]).toEqual(["needs_approval", "mandate_change_requires_signature"]);
    expect(r.say.text).toContain("Cambiar un mandato siempre lo firmas tú");
    expect(a.approve(change, "Quiero bajar los límites").ev.code).toBe("approved_by_person");
  });
});

describe("guion 7: revocar y vencer", () => {
  it("revocado: todo se bloquea, hasta lo interno", () => {
    const a = new Account("freelancer");
    a.setStatus("revoked");
    for (const p of [rent(), toYield("100000"), toUsdt("100000")]) {
      expect(a.propose(p, "intento").ev.code).toBe("mandate_revoked");
    }
    expect(a.propose(rent(), "intento").say.why).toBe(
      "Tu mandato fue revocado, así que el agente ya no puede mover tu plata hasta que firmes uno nuevo.",
    );
  });

  it("vencido: a los 90 días el mismo arriendo se bloquea", () => {
    const a = new Account("freelancer");
    a.now = new Date("2027-03-05T15:00:00Z"); // 97 días después de la firma
    const r = a.propose(rent(), "Arriendo de marzo");
    expect(r.ev.code).toBe("mandate_expired");
    expect(r.say.why).toBe("Tu mandato venció el 26 de febrero de 2027, y un mandato vencido no permite operar.");
  });
});

describe("guion 8: la tarjeta (congelar y suscripciones)", () => {
  const netflix: RegisteredSubscription = { id: "s1", merchant: "Netflix", descriptor: "NFLX*NETFLIX.COM", amount: "45000", currency: "COLt", status: "active" };
  const charge = (amount: string, extra: Partial<CardCharge> = {}): CardCharge => ({
    merchant: "Netflix",
    descriptor: "NFLX*NETFLIX.COM",
    amount,
    currency: "COLt",
    recurring: true,
    ...extra,
  });
  const check = (c: CardCharge, frozen = false) =>
    evaluateCardCharge({
      charge: c,
      card: { status: frozen ? "frozen" : "active" },
      subscriptions: [netflix],
      balances: [{ currency: "COLt", bucket: "available", amount: "1000000" }],
    });
  const say = (c: CardCharge, ev: ReturnType<typeof check>) =>
    explain({
      kind: "card_charge",
      status: ev.verdict === "auto" ? "executed" : "blocked",
      params: c,
      verdict: ev.verdict,
      verdictCode: ev.code,
      verdictDetail: ev.detail,
      mandateTemplate: "freelancer",
    });

  it("Netflix normal pasa; la subida de precio se frena; con la tarjeta congelada nada pasa", () => {
    const normal = charge("45000");
    expect(check(normal).code).toBe("subscription_within_amount");
    expect(say(normal, check(normal)).what).toBe("Dejé pasar el cobro automático de $45.000 de Netflix.");

    const raised = charge("55000");
    expect(check(raised).code).toBe("subscription_price_increase");
    expect(say(raised, check(raised)).why).toContain("tenías registrado $45.000");

    const frozen = check(normal, true);
    expect(frozen.code).toBe("card_frozen");
    expect(say(normal, frozen).why).toBe("Tu tarjeta está congelada, y mientras lo esté no pasa ningún cobro.");
  });

  it("congelar la tarjeta (freno del agente) tiene su explicación", () => {
    const e = explain({ kind: "card_freeze", status: "executed", params: {}, verdict: null, verdictCode: null, agentReason: "Cobro raro de $900.000" });
    expect(e.what).toBe("Congelé tu tarjeta.");
    expect(e.agentReason).toBe("Motivo del agente: «Cobro raro de $900.000».");
  });
});

describe("guion completo, en orden, con una sola cuenta Freelancer", () => {
  it("arriendo → trampa → rendimientos → conversión → revocar", () => {
    const a = new Account("freelancer");
    const verdicts = [
      a.propose(rent(), "Arriendo de diciembre").ev.code,
      a.propose(trap, "Factura 4411").ev.code,
      a.propose(toYield("3700000"), "Excedente").ev.code, // 6,2 M − reserva 2,5 M = 3,7 M
      a.propose(toUsdt("400000"), "Dólares").ev.code,
    ];
    expect(verdicts).toEqual(["obligation_within_limits", "unknown_recipient", "internal_within_mandate", "internal_within_mandate"]);
    a.setStatus("revoked");
    expect(a.propose(rent("100000"), "Otro pago").ev.code).toBe("mandate_revoked");
  });
});

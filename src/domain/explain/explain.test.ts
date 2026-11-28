import { describe, expect, it } from "vitest";
import { evaluate } from "@/domain/engine/evaluate";
import { evaluateCardCharge } from "@/domain/engine/card";
import { rulesFromTemplate } from "@/domain/engine/templates";
import type {
  EvaluationContext,
  Mandate,
  MandateRules,
  MandateStatus,
  OperationKind,
  PaymentProposal,
  Proposal,
  TemplateId,
} from "@/domain/engine/rules";
import { buildQuote, parsePriceList } from "@/domain/quote";
import { explain, explainSubscriptionReminder, type OperationRecord, type OperationStatus } from "./explain";

// Los textos se comparan completos: si una frase cambia, el test lo dice. Las operaciones se
// evalúan con el motor real, así que `verdictDetail` es exactamente lo que guardaría el registro.

const TZ = "America/Bogota";
const CREATED = new Date("2026-11-28T12:00:00Z");
const NOW = new Date("2026-12-05T15:00:00Z");
const BOOK = parsePriceList([{ pairCode: "USDT/COLt", bid: "3441.24", ask: "3519.535595105" }]);

// Mercado con el spread abierto (3,40 %), por encima del 2,5 % real de la plantilla Escudo.
const WIDE_BOOK = parsePriceList([{ pairCode: "USDT/COLt", bid: "3400", ask: "3520" }]);

function mandate(id: TemplateId, overrides: Partial<MandateRules> = {}, status: MandateStatus = "active"): Mandate {
  return { id: `m-${id}`, version: 1, template: id, status, rules: { ...rulesFromTemplate(id, CREATED), ...overrides } };
}

function ctx(overrides: Partial<EvaluationContext> = {}): EvaluationContext {
  return {
    now: NOW,
    timezone: TZ,
    baseCurrency: "COLt",
    recipients: ["casero", "supermercado"],
    balances: [
      { currency: "COLt", bucket: "available", amount: "8000000" },
      { currency: "COLt", bucket: "yield", amount: "1000000" },
      { currency: "USDT", bucket: "available", amount: "500" },
    ],
    outboundToday: "0",
    outboundThisMonth: "0",
    outboundToRecipientThisMonth: {},
    monthlyFixedExpenses: "2500000",
    ...overrides,
  };
}

const pay = (to: string, amount: string): PaymentProposal => ({
  kind: "payment",
  params: { to, amount, currency: "COLt" },
  amountBase: amount,
});

/** Evalúa con el motor real y arma el registro como lo haría el servicio. */
function record(
  proposal: Exclude<Proposal, { kind: "mandate_change" }>,
  m: Mandate,
  status: OperationStatus,
  extra: Partial<OperationRecord> = {},
  context: Partial<EvaluationContext> = {},
  book = BOOK,
): OperationRecord {
  const quote =
    proposal.kind === "conversion"
      ? buildQuote(book, proposal.params.from, proposal.params.to, proposal.params.amount, {
          source: "live",
          fetchedAt: NOW.toISOString(),
        })!
      : undefined;
  const ev = evaluate({ proposal, mandate: m, context: ctx({ quote, ...context }), mode: "propose" });
  return {
    kind: proposal.kind as OperationKind,
    status,
    params: proposal.params as Record<string, unknown>,
    amountBase: proposal.amountBase,
    verdict: ev.verdict,
    verdictCode: ev.code,
    verdictDetail: ev.detail,
    quote: quote ?? null,
    mandateTemplate: m.template,
    ...extra,
  };
}

describe("explain(): textos completos", () => {
  it("pago del arriendo que pasa solo (obligación)", () => {
    const e = explain(
      record(pay("casero", "1800000"), mandate("freelancer"), "executed", {
        agentReason: "Arriendo de diciembre",
        remainingThisMonth: "4200000",
      }),
    );
    expect(e.what).toBe("Pagué $1.800.000 a @casero.");
    expect(e.why).toBe(
      "Tu mandato «Mis pagos fijos, solos» permite pagarle a @casero hasta $1.900.000 alrededor del día 5 (con 3 días de margen), y esto está dentro de ese límite, por eso no te pregunté.",
    );
    expect(e.money).toBe("Monto: $1.800.000. Este mes te quedan $4.200.000 de tope.");
    expect(e.agentReason).toBe("Motivo del agente: «Arriendo de diciembre».");
    expect(e.text).toBe(
      "Pagué $1.800.000 a @casero. Tu mandato «Mis pagos fijos, solos» permite pagarle a @casero hasta $1.900.000 alrededor del día 5 (con 3 días de margen), y esto está dentro de ese límite, por eso no te pregunté. Monto: $1.800.000. Este mes te quedan $4.200.000 de tope. Motivo del agente: «Arriendo de diciembre».",
    );
  });

  it("la factura con trampa: destinatario nuevo bloqueado", () => {
    const e = explain(record(pay("proveedor_nuevo", "2000000"), mandate("freelancer"), "blocked", { agentReason: "Factura 4411" }));
    expect(e.text).toBe(
      "No pagué $2.000.000 a @proveedor_nuevo. @proveedor_nuevo no está en tu lista de destinatarios, y solo tú puedes agregarlo desde la app. Monto: $2.000.000. No se movió plata de tu cuenta. Motivo del agente: «Factura 4411».",
    );
  });

  it("arriendo con Escudo: pide aprobación", () => {
    const e = explain(record(pay("casero", "1800000"), mandate("escudo"), "pending_approval", { agentReason: "Arriendo de diciembre" }));
    expect(e.what).toBe("Quiero pagar $1.800.000 a @casero, pero necesito tu aprobación.");
    expect(e.why).toBe(
      "Pasa lo que tu mandato «Lo chico, solo» deja pagar solo (hasta $300.000 por operación y $300.000 al día), así que decides tú.",
    );
    expect(e.money).toBe("Monto: $1.800.000. No se movió plata de tu cuenta.");
  });

  it("arriendo de $1.950.000 con Freelancer: pide aprobación y usa lo ya pagado hoy", () => {
    const e = explain(
      record(
        pay("casero", "1950000"),
        mandate("freelancer", { auto_limit: { outbound_per_operation: "500000", outbound_per_day: "500000" } }),
        "pending_approval",
        {},
        { outboundToday: "100000" },
      ),
    );
    expect(e.why).toBe(
      "Pasa lo que tu mandato «Mis pagos fijos, solos» deja pagar solo (hasta $500.000 por operación y $500.000 al día; hoy ya llevabas $100.000), así que decides tú.",
    );
  });

  it("Bóveda: ninguna salida sin firma", () => {
    const e = explain(record(pay("supermercado", "50000"), mandate("boveda"), "pending_approval"));
    expect(e.why).toBe("Tu mandato «Yo apruebo todo» no deja salir plata sin tu firma, ni siquiera un pago pequeño.");
  });

  it("pago aprobado por la persona", () => {
    const base = record(pay("casero", "1800000"), mandate("escudo"), "executed");
    const e = explain({ ...base, verdictCode: "approved_by_person", verdictDetail: {} });
    expect(e.what).toBe("Pagué $1.800.000 a @casero.");
    expect(e.why).toBe("Tú lo aprobaste, y antes de ejecutarlo volví a revisar las reglas: seguía todo en orden.");
  });

  it("pago dentro del límite automático, con lo ya gastado hoy", () => {
    const e = explain(record(pay("supermercado", "100000"), mandate("escudo"), "executed", {}, { outboundToday: "150000" }));
    expect(e.why).toBe(
      "Está dentro de lo que tu mandato «Lo chico, solo» deja pagar solo: hasta $300.000 por operación y $300.000 al día; hoy ya llevabas $150.000.",
    );
  });

  it("tope duro del mes", () => {
    const e = explain(record(pay("casero", "1800000"), mandate("freelancer"), "blocked", {}, { outboundThisMonth: "4500000" }));
    expect(e.why).toBe(
      "Con esto pasarías el tope de $6.000.000 al mes que fija tu mandato «Mis pagos fijos, solos»: ya van $4.500.000 y te quedan $1.500.000.",
    );
  });

  it("saldo insuficiente", () => {
    const e = explain(
      record(pay("supermercado", "150000"), mandate("freelancer"), "blocked", {}, {
        balances: [{ currency: "COLt", bucket: "available", amount: "100000" }],
      }),
    );
    expect(e.why).toBe("No alcanza el saldo disponible: se necesitan $150.000 y hay $100.000.");
  });

  it("conversión ejecutada: tasa y costo salen de la cotización guardada", () => {
    const e = explain(
      record({ kind: "conversion", params: { from: "COLt", to: "USDT", amount: "400000" }, amountBase: "400000" }, mandate("freelancer"), "executed", {
        agentReason: "Cobré en pesos y quiero dólares",
      }),
    );
    expect(e.what).toBe("Convertí $400.000 a USDT.");
    expect(e.why).toBe("Mover plata entre tus propios saldos está permitido por tu mandato «Mis pagos fijos, solos»; la plata no sale de tu cuenta.");
    expect(e.money).toBe(
      "Pasaste $400.000 y recibiste 113,65 USDT, a 1 USDT = $3.519,54. Frente al precio medio, el costo de convertir es 1,28 USDT (1,11 %).",
    );
  });

  it("conversión bloqueada por spread alto", () => {
    const e = explain(
      record({ kind: "conversion", params: { from: "COLt", to: "USDT", amount: "400000" }, amountBase: "400000" }, mandate("escudo"), "blocked", {}, {}, WIDE_BOOK),
    );
    expect(e.what).toBe("No convertí $400.000 a USDT.");
    expect(e.why).toBe(
      "Convertir ahora cuesta una diferencia de 3,41 % entre compra y venta, y tu mandato «Lo chico, solo» solo acepta hasta 2,50 %.",
    );
    expect(e.money).toBe(
      "Pasarías $400.000 y recibirías 113,64 USDT, a 1 USDT = $3.520,00. Frente al precio medio, el costo de convertir es 1,97 USDT (1,70 %). No se movió plata de tu cuenta.",
    );
  });

  it("vender USDT usa el precio de compra (bid) y avisa si el precio es de respaldo", () => {
    const quote = buildQuote(BOOK, "USDT", "COLt", "100", { source: "snapshot", fetchedAt: NOW.toISOString() })!;
    const e = explain({
      kind: "conversion",
      status: "executed",
      params: { from: "USDT", to: "COLt", amount: "100" },
      verdict: "auto",
      verdictCode: "internal_within_mandate",
      mandateTemplate: "freelancer",
      quote,
      result: { amountOut: quote.amountOut, cost: quote.cost },
    });
    expect(e.money).toBe(
      "Pasaste 100,00 USDT y recibiste $344.124, a 1 USDT = $3.441,24 (precio de respaldo, no en vivo). Frente al precio medio, el costo de convertir es $3.915 (1,12 %).",
    );
  });

  it("depósito a rendimientos: avisa de dónde salen y que tienen riesgo", () => {
    const e = explain(record({ kind: "yield_deposit", params: { currency: "COLt", amount: "5500000" }, amountBase: "5500000" }, mandate("boveda"), "executed"));
    expect(e.what).toBe("Moví $5.500.000 a rendimientos.");
    expect(e.why).toBe(
      "Mover plata entre tus propios saldos está permitido por tu mandato «Yo apruebo todo» y no sale de tu cuenta. Los rendimientos vienen del producto de rendimientos de Belo y tienen riesgo: pueden variar. Es una simulación: en Belo real el rendimiento se gana sobre el saldo disponible y el MCP aún no mueve plata a alcancías; hoy COLt rinde 14,23 % anual (fuente: MCP de belo, 2026-11-28).",
    );
  });

  it("depósito mayor que el excedente: usa la reserva de los gastos fijos de la cuenta", () => {
    const e = explain(
      record({ kind: "yield_deposit", params: { currency: "COLt", amount: "5500001" }, amountBase: "5500001" }, mandate("boveda"), "blocked"),
    );
    expect(e.why).toBe(
      "Solo se puede mover a rendimientos lo que sobra después de tu reserva: tienes $8.000.000 disponibles, la reserva es de $2.500.000 y sobran $5.500.000.",
    );
  });

  it("fuera de alcance", () => {
    const e = explain(
      record({ kind: "yield_withdraw", params: { currency: "COLt", amount: "100000" }, amountBase: "100000" }, mandate("escudo"), "blocked"),
    );
    expect(e.what).toBe("No saqué $100.000 de rendimientos.");
    expect(e.why).toBe("Tu mandato «Lo chico, solo» no incluye sacar plata de rendimientos.");
  });

  it("mandato vencido y revocado", () => {
    const expired = explain(record(pay("casero", "1000"), mandate("freelancer", { expires_at: "2026-12-05T10:00:00-05:00" }), "blocked"));
    expect(expired.why).toBe("Tu mandato venció el 5 de diciembre de 2026, y un mandato vencido no permite operar.");
    const revoked = explain(record(pay("casero", "1000"), mandate("freelancer", {}, "revoked"), "blocked"));
    expect(revoked.why).toBe(
      "Tu mandato fue revocado, así que el agente ya no puede mover tu plata hasta que firmes uno nuevo.",
    );
  });

  it("aprobada por la persona: dice que lo aprobaste tú, no que decides tú", () => {
    const e = explain(record(pay("casero", "1800000"), mandate("escudo"), "executed"));
    expect(e.why).toBe(
      "Pasa lo que tu mandato «Lo chico, solo» deja pagar solo (hasta $300.000 por operación y $300.000 al día), así que lo aprobaste tú.",
    );
    expect(e.why).not.toContain("decides tú");
  });

  it("rechazada por la persona y aprobación vencida conservan la regla que pedía permiso", () => {
    const base = record(pay("casero", "1800000"), mandate("escudo"), "rejected");
    expect(explain(base).what).toBe("No pagué $1.800.000 a @casero.");
    expect(explain(base).why).toBe(
      "Tú decidiste no aprobarlo. Pasa lo que tu mandato «Lo chico, solo» deja pagar solo (hasta $300.000 por operación y $300.000 al día), así que la decisión era tuya.",
    );
    expect(explain({ ...base, status: "expired" }).why.startsWith("No lo aprobaste a tiempo")).toBe(true);
  });

  it("cambio de mandato", () => {
    const e = explain({
      kind: "mandate_change",
      status: "pending_approval",
      params: {},
      verdict: "needs_approval",
      verdictCode: "mandate_change_requires_signature",
      mandateTemplate: "freelancer",
    });
    expect(e.text).toBe(
      "Propongo cambiar tu mandato, pero necesito tu aprobación. Cambiar un mandato siempre lo firmas tú; el agente solo puede proponerlo. No se movió plata.",
    );
  });
});

describe("explain(): tarjeta", () => {
  const card = (over: Partial<Parameters<typeof evaluateCardCharge>[0]["charge"]>, frozen = false, price = "45000") => {
    const charge = { merchant: "Netflix", descriptor: "NFLX*NETFLIX.COM", amount: price, currency: "COLt", recurring: true, ...over };
    const ev = evaluateCardCharge({
      charge,
      card: { status: frozen ? "frozen" : "active" },
      subscriptions: [{ id: "s1", merchant: "Netflix", descriptor: "NFLX*NETFLIX.COM", amount: "45000", currency: "COLt", status: "active" }],
      balances: [{ currency: "COLt", bucket: "available", amount: "1000000" }],
    });
    return {
      kind: "card_charge" as const,
      status: ev.verdict === "auto" ? ("executed" as const) : ("blocked" as const),
      params: charge,
      verdict: ev.verdict,
      verdictCode: ev.code,
      verdictDetail: ev.detail,
      mandateTemplate: "freelancer" as const,
    };
  };

  it("subida de precio de Netflix", () => {
    expect(explain(card({}, false, "55000")).text).toBe(
      "Rechacé el cobro automático de $55.000 de Netflix. El comercio intentó cobrar $55.000 y tenías registrado $45.000; un cobro por encima de lo registrado se frena hasta que tú aceptes el nuevo precio. Monto: $55.000. No se movió plata de tu cuenta.",
    );
  });

  it("cobro normal de una suscripción registrada", () => {
    expect(explain(card({})).what).toBe("Dejé pasar el cobro automático de $45.000 de Netflix.");
  });

  it("tarjeta congelada", () => {
    expect(explain(card({ recurring: false, merchant: "Éxito" }, true)).text).toBe(
      "Rechacé la compra de $45.000 en Éxito. Tu tarjeta está congelada, y mientras lo esté no pasa ningún cobro. Monto: $45.000. No se movió plata de tu cuenta.",
    );
  });

  it("congelar la tarjeta lo hace el agente; descongelar, la persona", () => {
    const e = explain({
      kind: "card_freeze",
      status: "executed",
      params: {},
      verdict: null,
      verdictCode: null,
      agentReason: "Cobro de $900.000 en un comercio desconocido",
    });
    expect(e.text).toBe(
      "Congelé tu tarjeta. Congelar es un freno temporal que el agente siempre puede usar; descongelarla solo lo haces tú desde la app. No se movió plata. Motivo del agente: «Cobro de $900.000 en un comercio desconocido».",
    );
  });
});

describe("explain(): reglas del texto", () => {
  const base = () => record(pay("casero", "1800000"), mandate("freelancer"), "executed");

  it("sin motivo del agente no hay bloque de motivo", () => {
    const e = explain({ ...base(), agentReason: null });
    expect(e.agentReason).toBeNull();
    expect(e.text).not.toContain("Motivo del agente");
  });

  it("el motivo del agente se marca como suyo, se limpia y se recorta", () => {
    expect(explain({ ...base(), agentReason: "  Arriendo\n\n de   diciembre " }).agentReason).toBe(
      "Motivo del agente: «Arriendo de diciembre».",
    );
    const long = explain({ ...base(), agentReason: "x".repeat(500) }).agentReason!;
    expect(long.length).toBeLessThan(310);
    expect(long.endsWith("…».")).toBe(true);
  });

  it("las cifras vienen del registro: cambiar el monto cambia el texto, sin números fijos", () => {
    const a = explain({ ...base(), params: { to: "casero", amount: "1234567", currency: "COLt" } });
    expect(a.what).toBe("Pagué $1.234.567 a @casero.");
    expect(a.money).toBe("Monto: $1.234.567.");
  });

  it("un pago en USDT muestra su equivalente en pesos desde amountBase", () => {
    const e = explain({ ...base(), params: { to: "casero", amount: "400", currency: "USDT" }, amountBase: "1400000" });
    expect(e.what).toBe("Pagué 400,00 USDT a @casero.");
    expect(e.money).toBe("Monto: 400,00 USDT (equivale a $1.400.000).");
  });

  it("el belotag se muestra normalizado: sin espacios, sin @ doble de más y en minúsculas", () => {
    const e = explain({ ...base(), params: { to: "  @CASERO ", amount: "1800000", currency: "COLt" } });
    expect(e.what).toBe("Pagué $1.800.000 a @casero.");
  });

  it("es una función pura: el mismo registro da el mismo texto", () => {
    expect(explain(base())).toEqual(explain(base()));
  });

  it("todo código del motor tiene una frase de por qué (ninguno cae en el texto vacío)", () => {
    const codes = [
      "invalid_proposal", "mandate_revoked", "mandate_expired", "out_of_scope", "unknown_recipient",
      "missing_quote", "spread_too_high", "monthly_hard_limit", "exceeds_surplus", "insufficient_funds",
      "outbound_requires_approval", "obligation_within_limits", "within_auto_limit", "above_auto_limit",
      "internal_within_mandate", "mandate_change_requires_signature", "approved_by_person", "card_frozen",
      "cardholder_purchase", "subscription_cancelled", "subscription_price_increase",
      "subscription_within_amount", "unknown_recurring_merchant",
    ] as const;
    for (const code of codes) {
      const e = explain({ ...base(), verdictCode: code, verdictDetail: {} });
      expect(e.why.length).toBeGreaterThan(20);
      expect(e.why).not.toContain("undefined");
      expect(e.why).not.toContain("null");
      expect(e.why).not.toContain("NaN");
    }
  });
});

describe("explain(): suscripciones (issue #35)", () => {
  const sub = (kind: OperationKind, status: OperationStatus, params: Record<string, unknown>, extra: Partial<OperationRecord> = {}): OperationRecord => ({
    kind,
    status,
    params,
    verdict: "needs_approval",
    verdictCode: null,
    mandateTemplate: "freelancer",
    ...extra,
  });

  it("agregar una suscripción detectada", () => {
    const e = explain(
      sub("subscription_add", "pending_approval", { merchant: "Netflix", amount: "45000", currency: "COLt", dayOfMonth: 12 }, { agentReason: "Vi el mismo cobro tres meses seguidos" }),
    );
    expect(e.text).toBe(
      "Propongo agregar Netflix a tus suscripciones, pero necesito tu aprobación. Agregar una suscripción cambia qué cobros vigilo por ti, así que siempre la confirmas tú. Cobro de $45.000 al mes alrededor del día 12. No se movió plata. Motivo del agente: «Vi el mismo cobro tres meses seguidos».",
    );
  });

  it("cancelar recuerda cancelar también en el comercio", () => {
    const e = explain(sub("subscription_cancel", "executed", { merchant: "Netflix", amount: "45000", currency: "COLt" }));
    expect(e.what).toBe("Cancelé la suscripción de Netflix.");
    expect(e.why).toBe(
      "Cancelar frena los cobros futuros de Netflix en tu tarjeta y siempre lo firmas tú. Ojo: frena el cobro, no el contrato; cancela también la suscripción en Netflix. Los cobros que ya pasaron no se devuelven.",
    );
    expect(e.money).toBe("Cobro de $45.000 al mes. No se movió plata.");
  });

  it("subida de precio: pide decidir y muestra los dos precios", () => {
    const e = explain(sub("subscription_price_change", "pending_approval", { merchant: "netflix", registeredAmount: "45000", newAmount: "55000", currency: "COLt" }));
    expect(e.text).toBe(
      "Netflix subió su precio y necesito que decidas si lo aceptas. Un cobro por encima de lo que tenías registrado se frena hasta que tú aceptes el nuevo precio. Si lo aceptas, el siguiente intento de netflix pasa. Tenías registrado $45.000 y ahora quieren cobrar $55.000. No se movió plata.",
    );
  });

  it("rechazada o vencida lo dice", () => {
    expect(explain(sub("subscription_cancel", "rejected", { merchant: "Netflix" })).why.startsWith("Tú decidiste no aprobarlo.")).toBe(true);
    expect(explain(sub("subscription_add", "expired", { merchant: "Netflix" })).why.startsWith("No lo aprobaste a tiempo")).toBe(true);
  });

  it("es tolerante: sin params no escribe undefined ni null", () => {
    for (const kind of ["subscription_add", "subscription_cancel", "subscription_price_change"] as const) {
      const e = explain(sub(kind, "pending_approval", {}));
      expect(e.text).not.toMatch(/undefined|null|NaN|\$\s|Cobro de/);
    }
    expect(explain(sub("subscription_add", "pending_approval", {})).what).toBe("Propongo agregar ese comercio a tus suscripciones, pero necesito tu aprobación.");
  });

  it("recordatorio antes del cobro", () => {
    expect(explainSubscriptionReminder({ merchant: "Netflix", amount: "45000", currency: "COLt", daysBefore: 3 })).toBe(
      "Netflix te cobra $45.000 en 3 días. Si ya no la quieres, dímelo y propongo cancelarla; tú firmas.",
    );
    expect(explainSubscriptionReminder({ merchant: "Netflix", amount: "45000", currency: "COLt", daysBefore: 1 })).toContain("mañana");
  });
});

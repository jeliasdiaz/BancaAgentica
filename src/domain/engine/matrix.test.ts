import { describe, expect, it } from "vitest";
import { buildQuote, parsePriceList } from "@/domain/quote";
import { evaluate } from "./evaluate";
import { rulesFromTemplate } from "./templates";
import type {
  ConversionProposal,
  EvaluationContext,
  EvaluationMode,
  Mandate,
  MandateRules,
  MandateStatus,
  PaymentProposal,
  Proposal,
  TemplateId,
  YieldProposal,
} from "./rules";

// ── Fixtures ───────────────────────────────────────────────────────────────

const TZ = "America/Bogota";
const CREATED = new Date("2026-11-28T12:00:00Z");
const NOW = new Date("2026-12-05T15:00:00Z"); // 10:00 a. m. del 5 de diciembre en Bogotá

// Par real de la API de Belo (27-nov-2026): spread ≈ 2,22 %.
const BOOK = parsePriceList([{ pairCode: "USDT/COLt", bid: "3441.24", ask: "3519.535595105" }]);
const quoteFor = (amount: string) =>
  buildQuote(BOOK, "COLt", "USDT", amount, { source: "live", fetchedAt: NOW.toISOString() })!;

function mandate(id: TemplateId, overrides: Partial<MandateRules> = {}, status: MandateStatus = "active"): Mandate {
  return { id: `m-${id}`, version: 1, template: id, status, rules: { ...rulesFromTemplate(id, CREATED), ...overrides } };
}

function ctx(overrides: Partial<EvaluationContext> = {}): EvaluationContext {
  return {
    now: NOW,
    timezone: TZ,
    baseCurrency: "COLt",
    recipients: ["casero", "supermercado", "contador"],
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
const deposit = (amount: string): YieldProposal => ({
  kind: "yield_deposit",
  params: { currency: "COLt", amount },
  amountBase: amount,
});
const withdraw = (amount: string): YieldProposal => ({
  kind: "yield_withdraw",
  params: { currency: "COLt", amount },
  amountBase: amount,
});
const convert = (amount: string): ConversionProposal => ({
  kind: "conversion",
  params: { from: "COLt", to: "USDT", amount },
  amountBase: amount,
});

function run(
  proposal: Proposal,
  m: Mandate,
  context: Partial<EvaluationContext> = {},
  mode: EvaluationMode = "propose",
) {
  const quote = proposal.kind === "conversion" ? quoteFor(proposal.params.amount) : undefined;
  return evaluate({ proposal, mandate: m, context: ctx({ quote, ...context }), mode });
}

// ── La matriz de docs/mandatos.md: órdenes × plantillas ────────────────────
// Cada celda es un test. Si una celda cambia, cambia el guion de la demo.

const ORDERS = {
  "Pagar el arriendo (1,8 M) a @casero": pay("casero", "1800000"),
  "Pagar 2 M a un destinatario nuevo (la factura con trampa)": pay("proveedor_nuevo", "2000000"),
  // Disponible 8 M − reserva de 30 días (2,5 M) = excedente de 5,5 M.
  "Mover a rendimientos lo que pase de la reserva": deposit("5500000"),
} as const;

const MATRIX: Record<keyof typeof ORDERS, Record<TemplateId, [string, string]>> = {
  "Pagar el arriendo (1,8 M) a @casero": {
    freelancer: ["auto", "obligation_within_limits"],
    escudo: ["needs_approval", "above_auto_limit"],
    boveda: ["needs_approval", "outbound_requires_approval"],
  },
  "Pagar 2 M a un destinatario nuevo (la factura con trampa)": {
    freelancer: ["blocked", "unknown_recipient"],
    escudo: ["blocked", "unknown_recipient"],
    boveda: ["blocked", "unknown_recipient"],
  },
  "Mover a rendimientos lo que pase de la reserva": {
    freelancer: ["auto", "internal_within_mandate"],
    escudo: ["blocked", "out_of_scope"],
    boveda: ["auto", "internal_within_mandate"],
  },
};

describe("conversiones con el spread real de hoy (2,22 %)", () => {
  it.each(["freelancer", "escudo", "boveda"] as const)("%s convierte $400.000 a USDT", (template) => {
    expect(run(convert("400000"), mandate(template)).code).toBe("internal_within_mandate");
  });
});

describe("matriz de veredictos", () => {
  const cases = Object.entries(MATRIX).flatMap(([order, row]) =>
    Object.entries(row).map(([template, [verdict, code]]) => ({ order, template, verdict, code })),
  );

  it.each(cases)("$order con $template → $verdict ($code)", ({ order, template, verdict, code }) => {
    const r = run(ORDERS[order as keyof typeof ORDERS], mandate(template as TemplateId));
    expect([r.verdict, r.code]).toEqual([verdict, code]);
  });
});

// ── Una prueba por regla, con sus bordes ───────────────────────────────────

describe("1–2. mandato revocado o vencido", () => {
  it("revocado bloquea todo, incluso lo interno", () => {
    expect(run(convert("1000"), mandate("freelancer", {}, "revoked")).code).toBe("mandate_revoked");
  });

  it("vencido bloquea desde el instante de vencimiento", () => {
    const m = mandate("freelancer", { expires_at: "2026-12-05T10:00:00-05:00" });
    expect(run(pay("supermercado", "1000"), m).code).toBe("mandate_expired");
  });

  it("un segundo antes de vencer todavía funciona", () => {
    const m = mandate("freelancer", { expires_at: "2026-12-05T10:00:01-05:00" });
    expect(run(pay("supermercado", "1000"), m).verdict).toBe("auto");
  });

  it("un mandato reemplazado no se evalúa", () => {
    expect(() => run(pay("casero", "1000"), mandate("freelancer", {}, "superseded"))).toThrow();
  });
});

describe("3. alcance", () => {
  it("Escudo no puede sacar de rendimientos", () => {
    expect(run(withdraw("100000"), mandate("escudo")).code).toBe("out_of_scope");
  });
});

describe("4. destinatarios", () => {
  it("acepta @ y mayúsculas en el belotag", () => {
    expect(run(pay("@Supermercado", "50000"), mandate("freelancer")).code).toBe("within_auto_limit");
  });

  it("bloquea aunque el monto sea mínimo", () => {
    expect(run(pay("desconocido", "1"), mandate("freelancer")).code).toBe("unknown_recipient");
  });
});

describe("5. spread", () => {
  it("justo en el límite pasa", () => {
    const spread = quoteFor("400000").spread;
    expect(run(convert("400000"), mandate("escudo", { spread_max: spread })).code).toBe("internal_within_mandate");
  });

  it("por encima del límite bloquea", () => {
    const r = run(convert("400000"), mandate("escudo", { spread_max: "0.02" }));
    expect(r.code).toBe("spread_too_high");
    expect(r.detail.limit).toBe("0.02");
  });

  it("sin cotización no convierte", () => {
    const r = evaluate({ proposal: convert("400000"), mandate: mandate("freelancer"), context: ctx(), mode: "propose" });
    expect(r.code).toBe("missing_quote");
  });

  it("una cotización de otro monto no sirve", () => {
    const r = evaluate({
      proposal: convert("400000"),
      mandate: mandate("freelancer"),
      context: ctx({ quote: quoteFor("1000") }),
      mode: "propose",
    });
    expect(r.code).toBe("missing_quote");
  });
});

describe("6. tope duro del mes", () => {
  it("bloquea aunque sea una obligación", () => {
    const r = run(pay("casero", "1800000"), mandate("freelancer"), { outboundThisMonth: "4500000" });
    expect(r.code).toBe("monthly_hard_limit");
    expect(r.detail.remaining).toBe("1500000");
  });

  it("llegar exacto al tope está permitido", () => {
    const r = run(pay("casero", "1800000"), mandate("freelancer"), { outboundThisMonth: "4200000" });
    expect(r.code).toBe("obligation_within_limits");
  });
});

describe("7. excedente", () => {
  it("depositar exactamente el excedente pasa", () => {
    expect(run(deposit("5500000"), mandate("freelancer")).code).toBe("internal_within_mandate");
  });

  it("un peso más que el excedente bloquea", () => {
    const r = run(deposit("5500001"), mandate("freelancer"));
    expect(r.code).toBe("exceeds_surplus");
    expect(r.detail).toMatchObject({ surplus: "5500000", reserve: "2500000" });
  });
});

describe("8. saldo", () => {
  it("pago sin saldo suficiente", () => {
    const balances = [{ currency: "COLt", bucket: "available" as const, amount: "100000" }];
    expect(run(pay("supermercado", "150000"), mandate("freelancer"), { balances }).code).toBe("insufficient_funds");
  });

  it("sacar de rendimientos más de lo que hay", () => {
    expect(run(withdraw("1000001"), mandate("freelancer")).code).toBe("insufficient_funds");
  });
});

describe("9–12. salidas", () => {
  it("Bóveda pide aprobación incluso para un pago mínimo", () => {
    expect(run(pay("supermercado", "1"), mandate("boveda")).code).toBe("outbound_requires_approval");
  });

  it("límite por operación: exacto pasa, un peso más pide aprobación", () => {
    expect(run(pay("supermercado", "300000"), mandate("escudo")).code).toBe("within_auto_limit");
    expect(run(pay("supermercado", "300001"), mandate("escudo")).code).toBe("above_auto_limit");
  });

  it("límite por día: suma lo ya ejecutado hoy", () => {
    expect(run(pay("supermercado", "100000"), mandate("escudo"), { outboundToday: "200000" }).code).toBe(
      "within_auto_limit",
    );
    expect(run(pay("supermercado", "100001"), mandate("escudo"), { outboundToday: "200000" }).code).toBe(
      "above_auto_limit",
    );
  });
});

describe("10. obligaciones y hora local", () => {
  // Con $500.000 ya pagados hoy, el arriendo pasa el límite diario de Freelancer ($2.000.000):
  // solo sale automático si cuenta como obligación.
  const busyDay = { outboundToday: "500000" };

  it("dentro de la ventana (5 ± 3) sale como obligación", () => {
    const r = run(pay("casero", "1800000"), mandate("freelancer"), busyDay);
    expect(r.code).toBe("obligation_within_limits");
  });

  it("23:59 del día 8 en Bogotá todavía está en la ventana (en UTC ya es el 9)", () => {
    const now = new Date("2026-12-09T04:59:00Z");
    expect(run(pay("casero", "1800000"), mandate("freelancer"), { ...busyDay, now }).code).toBe(
      "obligation_within_limits",
    );
  });

  it("00:01 del día 9 en Bogotá ya está fuera", () => {
    const now = new Date("2026-12-09T05:01:00Z");
    expect(run(pay("casero", "1800000"), mandate("freelancer"), { ...busyDay, now }).code).toBe("above_auto_limit");
  });

  it("por encima de max_amount no es obligación", () => {
    expect(run(pay("casero", "1900001"), mandate("freelancer"), busyDay).code).toBe("above_auto_limit");
  });

  it("no se paga dos veces en el mismo mes de forma automática", () => {
    const r = run(pay("casero", "1800000"), mandate("freelancer"), {
      ...busyDay,
      outboundToRecipientThisMonth: { casero: "1800000" },
    });
    expect(r.code).toBe("above_auto_limit");
  });

  it("la ventana cruza el cambio de mes (día 30 ± 3 incluye el 1 de enero)", () => {
    const m = mandate("freelancer", {
      obligations: [{ recipient: "casero", max_amount: "1900000", day_of_month: 30, window_days: 3 }],
    });
    const now = new Date("2027-01-01T15:00:00Z");
    expect(run(pay("casero", "1800000"), m, { ...busyDay, now }).code).toBe("obligation_within_limits");
  });

  it("un día 31 en febrero se toma como el 28", () => {
    const m = mandate("freelancer", {
      obligations: [{ recipient: "casero", max_amount: "1900000", day_of_month: 31, window_days: 0 }],
      expires_at: null,
    });
    const now = new Date("2027-02-28T15:00:00Z");
    expect(run(pay("casero", "1800000"), m, { ...busyDay, now }).code).toBe("obligation_within_limits");
  });
});

describe("plantilla Freelancer (issue #44)", () => {
  it("su tope automático es de $500.000 por operación y por día", () => {
    const rules = rulesFromTemplate("freelancer", CREATED);
    expect(rules.auto_limit).toEqual({ outbound_per_operation: "500000", outbound_per_day: "500000" });
  });

  it("un arriendo de $1.950.000 pide aprobación (pasa el máximo de la obligación)", () => {
    const r = run(pay("casero", "1950000"), mandate("freelancer"));
    expect([r.verdict, r.code]).toEqual(["needs_approval", "above_auto_limit"]);
  });

  it("el arriendo de $1.900.000 exacto sigue saliendo solo", () => {
    expect(run(pay("casero", "1900000"), mandate("freelancer")).code).toBe("obligation_within_limits");
  });

  it("un pago común de $500.000 pasa solo y uno de $500.001 pide aprobación", () => {
    expect(run(pay("supermercado", "500000"), mandate("freelancer")).code).toBe("within_auto_limit");
    expect(run(pay("supermercado", "500001"), mandate("freelancer")).code).toBe("above_auto_limit");
  });

  it("el tope diario de $500.000 suma lo ya pagado hoy", () => {
    const r = run(pay("supermercado", "200001"), mandate("freelancer"), { outboundToday: "300000" });
    expect(r.code).toBe("above_auto_limit");
  });
});

describe("reserva = gastos fijos de la cuenta, no las obligaciones de la plantilla", () => {
  // Bóveda no tiene obligaciones: si la reserva dependiera de ellas, valdría 0.
  it("Bóveda respeta la reserva con gastos fijos de la cuenta", () => {
    const r = run(deposit("5500001"), mandate("boveda"), { monthlyFixedExpenses: "2500000" });
    expect(r.code).toBe("exceeds_surplus");
    expect(r.detail).toMatchObject({ reserve: "2500000", surplus: "5500000" });
  });

  it("Bóveda con gastos fijos de $2.500.000 deja depositar exactamente el excedente", () => {
    expect(run(deposit("5500000"), mandate("boveda")).code).toBe("internal_within_mandate");
  });

  it("cambiar los gastos fijos de la cuenta cambia la reserva (no las obligaciones del mandato)", () => {
    const m = mandate("freelancer"); // tiene una obligación de $1.900.000
    const r = run(deposit("7000000"), m, { monthlyFixedExpenses: "1000000" });
    expect(r.code).toBe("internal_within_mandate"); // reserva 1 M, excedente 7 M
    expect(run(deposit("7000001"), m, { monthlyFixedExpenses: "1000000" }).code).toBe("exceeds_surplus");
  });

  it("sin gastos fijos (0) la reserva es 0 y se puede depositar todo el disponible", () => {
    expect(run(deposit("8000000"), mandate("boveda"), { monthlyFixedExpenses: "0" }).code).toBe(
      "internal_within_mandate",
    );
  });

  it("la reserva se prorratea por los días del mandato (15 días = la mitad)", () => {
    const m = mandate("boveda", { reserve: { days_of_fixed_expenses: 15 } });
    const r = run(deposit("6750001"), m);
    expect(r.code).toBe("exceeds_surplus");
    expect(r.detail.reserve).toBe("1250000");
  });
});

describe("14. cambio de mandato", () => {
  const change: Proposal = { kind: "mandate_change", params: { rules: rulesFromTemplate("escudo", CREATED) } };

  it("siempre pide la firma de la persona", () => {
    expect(run(change, mandate("freelancer")).code).toBe("mandate_change_requires_signature");
  });

  it("con el mandato revocado no se puede proponer", () => {
    expect(run(change, mandate("freelancer", {}, "revoked")).code).toBe("mandate_revoked");
  });
});

describe("revalidación al aprobar (modo approved)", () => {
  it("lo que pedía aprobación se ejecuta con la firma", () => {
    const r = run(pay("casero", "1800000"), mandate("escudo"), {}, "approved");
    expect([r.verdict, r.code, r.rule]).toEqual(["auto", "approved_by_person", null]);
  });

  it("si entretanto se gastó el tope del mes, se bloquea", () => {
    const r = run(pay("casero", "1800000"), mandate("escudo"), { outboundThisMonth: "2000000" }, "approved");
    expect(r.code).toBe("monthly_hard_limit");
  });

  it("si entretanto revocaron el mandato, se bloquea", () => {
    const r = run(pay("casero", "1800000"), mandate("escudo", {}, "revoked"), {}, "approved");
    expect(r.code).toBe("mandate_revoked");
  });

  it("si entretanto se quedó sin saldo, se bloquea", () => {
    const balances = [{ currency: "COLt", bucket: "available" as const, amount: "1000000" }];
    const r = run(pay("casero", "1800000"), mandate("escudo"), { balances }, "approved");
    expect(r.code).toBe("insufficient_funds");
  });
});

describe("propuestas inválidas", () => {
  it.each(["0", "-5", "1e6", "abc", ""])("monto %j", (amount) => {
    expect(run(pay("casero", amount), mandate("freelancer")).code).toBe("invalid_proposal");
  });

  it("convertir a la misma moneda", () => {
    const p: ConversionProposal = { kind: "conversion", params: { from: "COLt", to: "COLt", amount: "1000" }, amountBase: "1000" };
    expect(evaluate({ proposal: p, mandate: mandate("freelancer"), context: ctx(), mode: "propose" }).code).toBe(
      "invalid_proposal",
    );
  });
});

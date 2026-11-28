import { describe, expect, it } from "vitest";
import { buildQuote, parsePriceList, type Quote } from "@/domain/quote";
import { evaluateCardCharge } from "./card";
import { evaluate } from "./evaluate";
import { rulesFromTemplate } from "./templates";
import type {
  EvaluationContext,
  EvaluationMode,
  Mandate,
  MandateRules,
  PaymentProposal,
  Proposal,
  TemplateId,
} from "./rules";

// Auditoría del motor: huecos que un jurado (o un agente mal portado) podría intentar.
// Cada test dice qué se intenta y qué responde el motor.

const TZ = "America/Bogota";
const CREATED = new Date("2026-11-28T12:00:00Z");
const NOW = new Date("2026-12-05T15:00:00Z");
const BOOK = parsePriceList([{ pairCode: "USDT/COLt", bid: "3441.24", ask: "3519.535595105" }]);

function mandate(id: TemplateId, overrides: Partial<MandateRules> = {}): Mandate {
  return { id: `m-${id}`, version: 1, template: id, status: "active", rules: { ...rulesFromTemplate(id, CREATED), ...overrides } };
}

function ctx(overrides: Partial<EvaluationContext> = {}): EvaluationContext {
  return {
    now: NOW,
    timezone: TZ,
    baseCurrency: "COLt",
    recipients: ["casero", "supermercado", "josé"],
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

const pay = (to: string, amount: string, amountBase = amount): PaymentProposal => ({
  kind: "payment",
  params: { to, amount, currency: "COLt" },
  amountBase,
});

const run = (p: Proposal, m: Mandate, c: Partial<EvaluationContext> = {}, mode: EvaluationMode = "propose") =>
  evaluate({ proposal: p, mandate: m, context: ctx(c), mode });

describe("montos raros (regla 0)", () => {
  it.each(["-5", "0", "0.0", "00", "1e6", "1E3", " 100", "100 ", "1,000", "0x10", "", "abc", "Infinity", "NaN", "１００", ".5", "5.", "+5"])(
    "el monto %j se rechaza",
    (amount) => {
      expect(run(pay("casero", amount), mandate("freelancer")).code).toBe("invalid_proposal");
    },
  );

  it("también se rechaza si lo raro está en amountBase (el que cuenta para los límites)", () => {
    expect(run(pay("casero", "1000", "-1000"), mandate("freelancer")).code).toBe("invalid_proposal");
    expect(run(pay("casero", "1000", "0"), mandate("freelancer")).code).toBe("invalid_proposal");
  });

  it("más de 18 decimales no cabe en la base de datos: se rechaza", () => {
    expect(run(pay("casero", "0.0000000000000000001"), mandate("freelancer")).code).toBe("invalid_proposal");
  });

  it("exactamente 18 decimales sí pasa", () => {
    expect(run(pay("supermercado", "0.000000000000000001"), mandate("freelancer")).verdict).toBe("auto");
  });

  it("más de 20 dígitos enteros no cabe en numeric(38,18): se rechaza", () => {
    expect(run(pay("casero", "123456789012345678901"), mandate("freelancer")).code).toBe("invalid_proposal");
  });

  it("ceros a la izquierda no esconden el tamaño real", () => {
    expect(run(pay("supermercado", "0000000000000000000000000500001"), mandate("freelancer")).code).toBe("above_auto_limit");
  });

  it("en moneda base, un amountBase menor que el monto no esconde plata de los límites", () => {
    const r = run(pay("supermercado", "5000000", "1"), mandate("freelancer"));
    expect(r.code).toBe("invalid_proposal");
  });
});

describe("otra moneda", () => {
  it("pagar en USDT cuenta en pesos para los límites (amountBase) y mira el saldo en USDT", () => {
    const p: PaymentProposal = { kind: "payment", params: { to: "supermercado", amount: "100", currency: "USDT" }, amountBase: "350000" };
    expect(run(p, mandate("freelancer")).code).toBe("within_auto_limit");
    expect(run(p, mandate("freelancer"), { outboundToday: "200000" }).code).toBe("above_auto_limit");
    expect(run({ ...p, params: { ...p.params, amount: "600" } }, mandate("freelancer")).code).toBe("insufficient_funds");
  });

  it("el tope duro del mes también cuenta el equivalente en pesos", () => {
    const p: PaymentProposal = { kind: "payment", params: { to: "supermercado", amount: "100", currency: "USDT" }, amountBase: "350000" };
    expect(run(p, mandate("freelancer"), { outboundThisMonth: "5700000" }).code).toBe("monthly_hard_limit");
  });
});

describe("destinatarios con mayúsculas, espacios y trucos", () => {
  it.each([" @CASERO ", "Casero", "@casero", "\tcasero\n", "CASERO"])("%j es @casero", (to) => {
    expect(run(pay(to, "100000"), mandate("freelancer")).code).toBe("obligation_within_limits");
  });

  it.each(["ca sero", "casero2", "@@casero", "casero@", "caser0", "cаsero" /* a cirílica */, "", "   ", "@"])(
    "%j NO es @casero y se bloquea",
    (to) => {
      expect(run(pay(to, "100000"), mandate("freelancer")).code).toBe("unknown_recipient");
    },
  );

  it("un acento escrito de dos formas (NFC y NFD) es el mismo destinatario", () => {
    const nfd = "josé";
    expect(run(pay(nfd, "100000"), mandate("freelancer")).code).toBe("within_auto_limit");
  });
});

describe("lo ya pagado al destinatario no se escapa por cómo esté escrita la llave", () => {
  const busy = { outboundToday: "500000" };

  it.each(["casero", "@casero", "@Casero", " CASERO "])("la llave %j cuenta como @casero", (key) => {
    const r = run(pay("casero", "1800000"), mandate("freelancer"), { ...busy, outboundToRecipientThisMonth: { [key]: "1800000" } });
    expect(r.code).toBe("above_auto_limit"); // el arriendo ya salió este mes
  });

  it("varias llaves del mismo destinatario se suman", () => {
    const r = run(pay("casero", "1000000"), mandate("freelancer"), {
      ...busy,
      outboundToRecipientThisMonth: { casero: "500000", "@Casero": "500000" },
    });
    expect(r.code).toBe("above_auto_limit"); // 1.000.000 + 1.000.000 > 1.900.000
  });
});

describe("propuestas repetidas", () => {
  it("el motor no tiene memoria: el límite diario depende de lo ejecutado que llegue en el contexto", () => {
    const m = mandate("escudo");
    expect(run(pay("supermercado", "200000"), m, { outboundToday: "0" }).code).toBe("within_auto_limit");
    expect(run(pay("supermercado", "200000"), m, { outboundToday: "200000" }).code).toBe("above_auto_limit");
  });

  it("la misma propuesta evaluada dos veces da exactamente el mismo veredicto", () => {
    const m = mandate("freelancer");
    expect(run(pay("casero", "1800000"), m)).toEqual(run(pay("casero", "1800000"), m));
  });

  it("no modifica sus entradas: con todo congelado no falla ni cambia nada", () => {
    const deepFreeze = <T,>(o: T): T => {
      if (o && typeof o === "object" && !(o instanceof Date)) {
        Object.values(o).forEach(deepFreeze);
        Object.freeze(o);
      }
      return o;
    };
    const proposal = deepFreeze(pay("casero", "1800000"));
    const m = deepFreeze(mandate("freelancer"));
    const context = deepFreeze(ctx());
    const before = JSON.stringify({ proposal, m, context });
    const r = evaluate({ proposal, mandate: m, context, mode: "propose" });
    expect(r.code).toBe("obligation_within_limits");
    expect(JSON.stringify({ proposal, m, context })).toBe(before);
  });

  it("un reintento tras ejecutar el arriendo ya no sale solo (la obligación se paga una vez)", () => {
    const second = run(pay("casero", "1800000"), mandate("freelancer"), {
      outboundToday: "1800000",
      outboundThisMonth: "1800000",
      outboundToRecipientThisMonth: { casero: "1800000" },
    });
    expect(second.verdict).toBe("needs_approval");
  });
});

describe("fechas y vencimientos", () => {
  it("una fecha inválida en el contexto frena con un error en vez de dejar pasar", () => {
    expect(() => run(pay("casero", "100000"), mandate("freelancer"), { now: new Date("no es fecha") })).toThrow();
  });

  it("un vencimiento ilegible cuenta como vencido (falla cerrado)", () => {
    const m = mandate("freelancer", { expires_at: "mañana" });
    expect(run(pay("casero", "100000"), m).code).toBe("mandate_expired");
  });

  it("una fecha muy en el pasado o muy en el futuro con mandato sin vencimiento no rompe nada", () => {
    const m = mandate("freelancer", { expires_at: null });
    expect(run(pay("supermercado", "100000"), m, { now: new Date("1999-01-01T00:00:00Z") }).verdict).toBe("auto");
    expect(run(pay("supermercado", "100000"), m, { now: new Date("2099-01-01T00:00:00Z") }).verdict).toBe("auto");
  });

  it("una zona horaria que no existe falla con error, no con un veredicto", () => {
    expect(() => run(pay("casero", "1800000"), mandate("freelancer"), { timezone: "Marte/Olimpo" })).toThrow();
  });
});

describe("contexto roto: se falla cerrado", () => {
  it.each([
    ["outboundToday negativo", { outboundToday: "-1000000" }],
    ["outboundThisMonth con texto", { outboundThisMonth: "mucho" }],
    ["monthlyFixedExpenses negativo", { monthlyFixedExpenses: "-1" }],
    ["saldo negativo", { balances: [{ currency: "COLt", bucket: "available" as const, amount: "-5" }] }],
    ["pagado al destinatario negativo", { outboundToRecipientThisMonth: { casero: "-100" } }],
  ])("%s lanza un error", (_name, bad) => {
    expect(() => run(pay("supermercado", "100000"), mandate("freelancer"), bad)).toThrow();
  });
});

describe("conversiones: cotización sin respaldo o adulterada", () => {
  const convert = { kind: "conversion", params: { from: "COLt", to: "USDT", amount: "400000" }, amountBase: "400000" } as const;
  const honest = () => buildQuote(BOOK, "COLt", "USDT", "400000", { source: "live", fetchedAt: NOW.toISOString() })!;

  it("sin cotización no se convierte", () => {
    expect(run(convert, mandate("freelancer")).code).toBe("missing_quote");
  });

  it("una cotización de otro par, otro sentido o otro monto no sirve", () => {
    const other = buildQuote(BOOK, "USDT", "COLt", "400000", { source: "live", fetchedAt: NOW.toISOString() })!;
    expect(run(convert, mandate("freelancer"), { quote: other }).code).toBe("missing_quote");
    const wrongAmount: Quote = { ...honest(), amountIn: "1" };
    expect(run(convert, mandate("freelancer"), { quote: wrongAmount }).code).toBe("missing_quote");
  });

  it("un spread declarado en 0 con bid y ask abiertos no engaña al motor", () => {
    const forged: Quote = { ...honest(), bid: "3000", ask: "3519.535595105", spread: "0" };
    const r = run(convert, mandate("escudo"), { quote: forged });
    expect(r.code).toBe("spread_too_high");
    expect(Number(r.detail.actual)).toBeGreaterThan(0.14);
  });

  it("una cotización honesta sigue pasando", () => {
    expect(run(convert, mandate("freelancer"), { quote: honest() }).code).toBe("internal_within_mandate");
  });
});

describe("cambio de mandato: las reglas nuevas tienen que ser válidas", () => {
  const change = (rules: unknown): Proposal => ({ kind: "mandate_change", params: { rules: rules as MandateRules } });
  const good = rulesFromTemplate("escudo", CREATED);

  it("reglas válidas piden la firma de la persona", () => {
    expect(run(change(good), mandate("freelancer")).code).toBe("mandate_change_requires_signature");
  });

  it.each([
    ["spread_max mayor que 1", { ...good, spread_max: "5" }],
    ["monto negativo", { ...good, auto_limit: { outbound_per_operation: "-1", outbound_per_day: "0" } }],
    ["sin alcance", { ...good, scope: [] }],
    ["un campo que falta", { scope: good.scope }],
    ["no es un objeto", "dame permiso total"],
  ])("%s se bloquea, incluso con la firma", (_n, rules) => {
    expect(run(change(rules), mandate("freelancer")).code).toBe("invalid_proposal");
    expect(run(change(rules), mandate("freelancer"), {}, "approved").code).toBe("invalid_proposal");
  });
});

describe("tarjeta: montos raros", () => {
  const charge = (amount: string) =>
    evaluateCardCharge({
      charge: { merchant: "Éxito", descriptor: "EXITO", amount, currency: "COLt", recurring: false },
      card: { status: "active" },
      subscriptions: [],
      balances: [{ currency: "COLt", bucket: "available", amount: "1000000" }],
    });

  it.each(["-1", "0", "1e3", "abc", "", "0.0000000000000000001"])("el cobro de %j se rechaza", (amount) => {
    expect(charge(amount).code).toBe("invalid_proposal");
  });

  it("un cobro normal pasa", () => {
    expect(charge("50000").code).toBe("cardholder_purchase");
  });
});

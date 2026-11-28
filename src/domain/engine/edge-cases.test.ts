import { describe, expect, it } from "vitest";
import { Decimal } from "@/domain/money";
import { buildQuote, parsePriceList } from "@/domain/quote";
import { addMonths, isWithinMonthlyWindow, localDate, localDayRange, localMonthRange, zonedMidnight } from "@/domain/time";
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
} from "./rules";

// Casos borde de docs/arquitectura.md §14: zona horaria, ventanas de obligación, vencimiento,
// revocación y spread. Complementa a matrix.test.ts (que ya cubre la matriz y los bordes simples).

const TZ = "America/Bogota"; // UTC−5, sin horario de verano
const CREATED = new Date("2026-11-28T12:00:00Z");
const NOW = new Date("2026-12-05T15:00:00Z");
const BOOK = parsePriceList([{ pairCode: "USDT/COLt", bid: "3441.24", ask: "3519.535595105" }]);
const quoteFor = (amount: string, at = NOW) =>
  buildQuote(BOOK, "COLt", "USDT", amount, { source: "live", fetchedAt: at.toISOString() })!;

function mandate(overrides: Partial<MandateRules> = {}, status: MandateStatus = "active"): Mandate {
  return {
    id: "m-freelancer",
    version: 1,
    template: "freelancer",
    status,
    rules: { ...rulesFromTemplate("freelancer", CREATED), ...overrides },
  };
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
const convert = (amount: string): ConversionProposal => ({
  kind: "conversion",
  params: { from: "COLt", to: "USDT", amount },
  amountBase: amount,
});

const run = (
  proposal: PaymentProposal | ConversionProposal,
  m: Mandate,
  context: Partial<EvaluationContext> = {},
  mode: EvaluationMode = "propose",
) => evaluate({ proposal, mandate: m, context: ctx(context), mode });

// Un día de mucho movimiento: el arriendo solo pasa si cuenta como obligación.
const busy = { outboundToday: "500000" };
const rent = pay("casero", "1800000");

describe("zona horaria: cambio de día (America/Bogota)", () => {
  it("23:59:59 del 4 y 00:00:00 del 5 caen en días locales distintos", () => {
    expect(localDate(new Date("2026-12-05T04:59:59Z"), TZ)).toEqual({ year: 2026, month: 12, day: 4 });
    expect(localDate(new Date("2026-12-05T05:00:00Z"), TZ)).toEqual({ year: 2026, month: 12, day: 5 });
  });

  it("el rango del día es [medianoche, medianoche) y mide 24 horas", () => {
    const { start, end } = localDayRange(new Date("2026-12-05T05:00:00Z"), TZ);
    expect(start.toISOString()).toBe("2026-12-05T05:00:00.000Z");
    expect(end.getTime() - start.getTime()).toBe(86_400_000);
  });

  it("a las 7:30 p. m. de Bogotá ya es el día siguiente en UTC, pero el día local sigue siendo el mismo", () => {
    const at = new Date("2026-12-06T00:30:00Z");
    expect(localDate(at, TZ).day).toBe(5);
    expect(localDayRange(at, TZ).start.toISOString()).toBe("2026-12-05T05:00:00.000Z");
  });
});

describe("zona horaria: cambio de mes y de año", () => {
  it("23:59:59 del 30 de noviembre es noviembre; 00:00:00 del 1 de diciembre es diciembre", () => {
    expect(localMonthRange(new Date("2026-12-01T04:59:59Z"), TZ).start.toISOString()).toBe("2026-11-01T05:00:00.000Z");
    expect(localMonthRange(new Date("2026-12-01T05:00:00Z"), TZ).start.toISOString()).toBe("2026-12-01T05:00:00.000Z");
  });

  it("el mes de noviembre termina donde empieza el de diciembre (sin hueco ni traslape)", () => {
    const nov = localMonthRange(new Date("2026-11-15T12:00:00Z"), TZ);
    const dic = localMonthRange(new Date("2026-12-15T12:00:00Z"), TZ);
    expect(nov.end.toISOString()).toBe(dic.start.toISOString());
  });

  it("de diciembre a enero cambia el año", () => {
    expect(localDate(new Date("2027-01-01T04:59:59Z"), TZ)).toEqual({ year: 2026, month: 12, day: 31 });
    expect(localDate(new Date("2027-01-01T05:00:00Z"), TZ)).toEqual({ year: 2027, month: 1, day: 1 });
    expect(addMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
  });

  it("febrero mide 28 días en un año normal y 29 en uno bisiesto", () => {
    const days = (iso: string) => {
      const { start, end } = localMonthRange(new Date(iso), TZ);
      return (end.getTime() - start.getTime()) / 86_400_000;
    };
    expect(days("2027-02-10T12:00:00Z")).toBe(28);
    expect(days("2028-02-10T12:00:00Z")).toBe(29);
  });

  it("la medianoche local de una zona con horario de verano se calcula bien", () => {
    // Nueva York pasa a UTC−4 el 8 de marzo de 2026.
    expect(zonedMidnight({ year: 2026, month: 3, day: 7 }, "America/New_York").toISOString()).toBe("2026-03-07T05:00:00.000Z");
    expect(zonedMidnight({ year: 2026, month: 3, day: 9 }, "America/New_York").toISOString()).toBe("2026-03-09T04:00:00.000Z");
  });
});

describe("ventanas de obligación (día 5, window_days 3: del 2 al 8)", () => {
  it.each([
    ["2 de dic., 00:00 en Bogotá (primer instante dentro)", "2026-12-02T05:00:00Z", "obligation_within_limits"],
    ["1 de dic., 23:59 en Bogotá (un minuto antes)", "2026-12-02T04:59:00Z", "above_auto_limit"],
    ["5 de dic., el día exacto", "2026-12-05T17:00:00Z", "obligation_within_limits"],
    ["8 de dic., 23:59 en Bogotá (último instante dentro)", "2026-12-09T04:59:00Z", "obligation_within_limits"],
    ["9 de dic., 00:00 en Bogotá (primer instante fuera)", "2026-12-09T05:00:00Z", "above_auto_limit"],
  ])("%s", (_name, iso, code) => {
    expect(run(rent, mandate(), { ...busy, now: new Date(iso) }).code).toBe(code);
  });

  it("window_days 0: solo el día exacto", () => {
    const m = mandate({ obligations: [{ recipient: "casero", max_amount: "1900000", day_of_month: 5, window_days: 0 }] });
    const at = (iso: string) => run(rent, m, { ...busy, now: new Date(iso) }).code;
    expect(at("2026-12-05T05:00:00Z")).toBe("obligation_within_limits");
    expect(at("2026-12-06T04:59:00Z")).toBe("obligation_within_limits");
    expect(at("2026-12-05T04:59:00Z")).toBe("above_auto_limit");
    expect(at("2026-12-06T05:00:00Z")).toBe("above_auto_limit");
  });

  it("window_days 14 (el máximo) cubre dos semanas a cada lado", () => {
    const m = mandate({ obligations: [{ recipient: "casero", max_amount: "1900000", day_of_month: 15, window_days: 14 }] });
    const at = (iso: string) => run(rent, m, { ...busy, now: new Date(iso) }).code;
    expect(at("2026-12-01T15:00:00Z")).toBe("obligation_within_limits");
    expect(at("2026-12-29T15:00:00Z")).toBe("obligation_within_limits");
    expect(at("2026-12-30T15:00:00Z")).toBe("above_auto_limit");
  });

  it("la ventana de un día 1 mira hacia atrás, al mes anterior (28 de nov. con ±3)", () => {
    const m = mandate({ obligations: [{ recipient: "casero", max_amount: "1900000", day_of_month: 1, window_days: 3 }] });
    expect(run(rent, m, { ...busy, now: new Date("2026-11-28T15:00:00Z") }).code).toBe("obligation_within_limits");
    expect(run(rent, m, { ...busy, now: new Date("2026-11-27T15:00:00Z") }).code).toBe("above_auto_limit");
  });

  it("un día 31 en un mes de 30 días se toma como el 30", () => {
    expect(isWithinMonthlyWindow(new Date("2026-11-30T15:00:00Z"), TZ, 31, 0)).toBe(true);
    expect(isWithinMonthlyWindow(new Date("2026-11-29T15:00:00Z"), TZ, 31, 0)).toBe(false);
  });

  it("un día 30 en febrero de un año bisiesto se toma como el 29", () => {
    expect(isWithinMonthlyWindow(new Date("2028-02-29T15:00:00Z"), TZ, 30, 0)).toBe(true);
    expect(isWithinMonthlyWindow(new Date("2028-02-28T15:00:00Z"), TZ, 30, 0)).toBe(false);
  });

  it("el monto exacto del máximo pasa y un peso más no; lo ya pagado en el mes cuenta", () => {
    expect(run(pay("casero", "1900000"), mandate(), busy).code).toBe("obligation_within_limits");
    expect(run(pay("casero", "1900001"), mandate(), busy).code).toBe("above_auto_limit");
    const paid = { outboundToRecipientThisMonth: { casero: "100000" } };
    expect(run(pay("casero", "1800000"), mandate(), { ...busy, ...paid }).code).toBe("obligation_within_limits");
    expect(run(pay("casero", "1800001"), mandate(), { ...busy, ...paid }).code).toBe("above_auto_limit");
  });

  it("el belotag de la obligación se compara sin @ ni mayúsculas", () => {
    expect(run(pay("@CASERO", "1800000"), mandate(), busy).code).toBe("obligation_within_limits");
  });
});

describe("tope duro del mes", () => {
  it("el último segundo del mes todavía pertenece a ese mes y el siguiente empieza otro", () => {
    const lastSecond = new Date("2026-12-01T04:59:59Z");
    const { end } = localMonthRange(lastSecond, TZ);
    expect(end.toISOString()).toBe("2026-12-01T05:00:00.000Z");
    expect(lastSecond.getTime()).toBeLessThan(end.getTime());
  });

  it("con el contador del mes nuevo en cero el tope vuelve a estar libre", () => {
    expect(run(rent, mandate(), { outboundThisMonth: "4300000" }).code).toBe("monthly_hard_limit");
    expect(run(rent, mandate(), { outboundThisMonth: "0" }).code).toBe("obligation_within_limits");
  });

  it("el tope duro cuenta el monto en moneda base, no el de la moneda original", () => {
    const p: PaymentProposal = {
      kind: "payment",
      params: { to: "casero", amount: "400", currency: "USDT" },
      amountBase: "1400000",
    };
    const r = evaluate({
      proposal: p,
      mandate: mandate(),
      context: ctx({ balances: [{ currency: "USDT", bucket: "available", amount: "500" }], outboundThisMonth: "4600001" }),
      mode: "propose",
    });
    expect(r.code).toBe("monthly_hard_limit");
  });
});

describe("mandato vencido en el límite", () => {
  const m = mandate({ expires_at: "2026-12-05T10:00:00-05:00" }); // = 15:00:00 UTC
  const at = (iso: string) => run(pay("supermercado", "1000"), m, { now: new Date(iso) });

  it("un milisegundo antes de vencer funciona", () => {
    expect(at("2026-12-05T14:59:59.999Z").verdict).toBe("auto");
  });

  it("en el instante exacto del vencimiento ya está vencido", () => {
    const r = at("2026-12-05T15:00:00.000Z");
    expect([r.verdict, r.code, r.rule]).toEqual(["blocked", "mandate_expired", 2]);
  });

  it("un milisegundo después sigue vencido", () => {
    expect(at("2026-12-05T15:00:00.001Z").code).toBe("mandate_expired");
  });

  it("el vencimiento escrito en UTC es el mismo instante", () => {
    const utc = mandate({ expires_at: "2026-12-05T15:00:00Z" });
    expect(run(pay("supermercado", "1000"), utc, { now: new Date("2026-12-05T14:59:59Z") }).verdict).toBe("auto");
    expect(run(pay("supermercado", "1000"), utc, { now: new Date("2026-12-05T15:00:00Z") }).code).toBe("mandate_expired");
  });

  it("bloquea incluso lo interno y un cambio de mandato", () => {
    expect(run(convert("1000"), m, { now: new Date("2026-12-05T15:00:00Z"), quote: quoteFor("1000") }).code).toBe(
      "mandate_expired",
    );
    const change = { kind: "mandate_change" as const, params: { rules: rulesFromTemplate("escudo", CREATED) } };
    const r = evaluate({ proposal: change, mandate: m, context: ctx({ now: new Date("2026-12-05T15:00:00Z") }), mode: "propose" });
    expect(r.code).toBe("mandate_expired");
  });

  it("al aprobar un pago pendiente cuyo mandato venció entretanto, se bloquea", () => {
    const early = mandate({ expires_at: "2026-12-05T09:00:00-05:00" });
    expect(run(rent, early, {}, "approved").code).toBe("mandate_expired");
  });

  it("sin vencimiento (null) nunca vence", () => {
    const forever = mandate({ expires_at: null });
    expect(run(pay("supermercado", "1000"), forever, { now: new Date("2099-01-01T00:00:00Z") }).verdict).toBe("auto");
  });
});

describe("mandato revocado", () => {
  const revoked = mandate({}, "revoked");

  it("bloquea pagos, conversiones y cambios con la regla 1", () => {
    const change = { kind: "mandate_change" as const, params: { rules: rulesFromTemplate("escudo", CREATED) } };
    for (const proposal of [rent, convert("1000"), change]) {
      const r = evaluate({ proposal, mandate: revoked, context: ctx({ quote: quoteFor("1000") }), mode: "propose" });
      expect([r.verdict, r.code, r.rule]).toEqual(["blocked", "mandate_revoked", 1]);
    }
  });

  it("gana sobre el vencimiento: revocado y vencido a la vez dice revocado", () => {
    expect(run(rent, mandate({ expires_at: "2026-01-01T00:00:00Z" }, "revoked")).code).toBe("mandate_revoked");
  });

  it("un monto inválido se detecta antes que la revocación", () => {
    expect(run(pay("casero", "0"), revoked).code).toBe("invalid_proposal");
  });
});

// Regla: spread real > spread_max bloquea; spread real <= spread_max pasa. En estos tests el precio
// (y por tanto el spread real, ≈2,22 %) no cambia: lo que se mueve es el límite spread_max.
describe("spread: en el límite y un pelo por encima", () => {
  const exact = quoteFor("400000").spread;
  const withLimit = (limit: string, mode: EvaluationMode = "propose") =>
    run(convert("400000"), mandate({ spread_max: limit }), { quote: quoteFor("400000") }, mode);

  it("spread real exactamente igual a spread_max pasa (el precio no cambia; se mueve el límite)", () => {
    expect(withLimit(exact).code).toBe("internal_within_mandate");
  });

  it("el spread real queda un pelo POR ENCIMA de spread_max (límite = spread − 1e-12): bloquea", () => {
    const limit = new Decimal(exact).minus("1e-12").toFixed();
    const r = withLimit(limit);
    expect([r.verdict, r.code, r.rule]).toEqual(["blocked", "spread_too_high", 5]);
    expect(r.detail).toMatchObject({ limit, actual: exact });
  });

  it("el spread real queda un pelo POR DEBAJO de spread_max (límite = spread + 1e-12): pasa", () => {
    expect(withLimit(new Decimal(exact).plus("1e-12").toFixed()).code).toBe("internal_within_mandate");
  });

  it("con el límite en 0 bloquea cualquier spread positivo", () => {
    expect(withLimit("0").code).toBe("spread_too_high");
  });

  it("el spread alto se detecta antes que el saldo insuficiente (regla 5 antes que 8)", () => {
    const r = run(convert("400000"), mandate({ spread_max: "0.01" }), { quote: quoteFor("400000"), balances: [] });
    expect(r.code).toBe("spread_too_high");
  });

  it("también se revalida al aprobar", () => {
    expect(withLimit("0.01", "approved").code).toBe("spread_too_high");
  });
});

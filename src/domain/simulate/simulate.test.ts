import { describe, expect, it } from "vitest";
import { DEMO_HISTORY, DEMO_OPTIONS } from "@/domain/demo/history";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { compareTemplates, simulateMandate, type HistoryEvent } from "./simulate";

const pay = (id: string, at: string, to: string, amount: string, extra: Partial<HistoryEvent> = {}): HistoryEvent =>
  ({ id, at, label: id, type: "payment", to, amount, currency: "COLt", ...extra }) as HistoryEvent;

const small = {
  startingBalances: [{ currency: "COLt", bucket: "available" as const, amount: "20000000" }],
  recipients: ["casero", "tienda"],
};
const SIGNED = new Date("2026-12-01T00:00:00-05:00");
const escudo = () => rulesFromTemplate("escudo", SIGNED);

describe("simulateMandate(): reproduce en orden y acumula el contexto", () => {
  it("el límite diario se acumula en el mismo día local y se reinicia al día siguiente", () => {
    const h = [
      pay("a", "2026-12-02T09:00:00-05:00", "tienda", "200000"),
      pay("b", "2026-12-02T21:00:00-05:00", "tienda", "200000"), // mismo día: 400.000 > 300.000
      pay("c", "2026-12-03T00:01:00-05:00", "tienda", "200000"), // día nuevo
    ];
    const codes = simulateMandate(h, escudo(), small).items.map((i) => i.code);
    expect(codes).toEqual(["within_auto_limit", "above_auto_limit", "within_auto_limit"]);
  });

  it("23:59 y 00:01 de Bogotá caen en días distintos aunque en UTC sean casi el mismo instante", () => {
    const h = [pay("a", "2026-12-02T23:59:00-05:00", "tienda", "300000"), pay("b", "2026-12-03T00:01:00-05:00", "tienda", "300000")];
    expect(simulateMandate(h, escudo(), small).items.map((i) => i.code)).toEqual(["within_auto_limit", "within_auto_limit"]);
  });

  it("el tope del mes se acumula y se reinicia al cambiar de mes", () => {
    const rules = { ...escudo(), hard_limit: { outbound_per_month: "500000" } };
    const h = [
      pay("a", "2026-12-02T09:00:00-05:00", "tienda", "300000"),
      pay("b", "2026-12-04T09:00:00-05:00", "tienda", "300000"), // 600.000 > 500.000
      pay("c", "2027-01-02T09:00:00-05:00", "tienda", "300000"), // mes nuevo
    ];
    expect(simulateMandate(h, rules, small).items.map((i) => i.code)).toEqual(["within_auto_limit", "monthly_hard_limit", "within_auto_limit"]);
  });

  it("ordena por fecha aunque el historial venga desordenado", () => {
    const h = [pay("late", "2026-12-04T09:00:00-05:00", "tienda", "300000"), pay("early", "2026-12-04T08:00:00-05:00", "tienda", "300000")];
    const r = simulateMandate(h, escudo(), small);
    expect(r.items.map((i) => i.id)).toEqual(["early", "late"]);
    expect(r.items.map((i) => i.code)).toEqual(["within_auto_limit", "above_auto_limit"]);
  });

  it("el saldo se va gastando: sin saldo se bloquea", () => {
    const h = [pay("a", "2026-12-02T09:00:00-05:00", "tienda", "300000"), pay("b", "2026-12-03T09:00:00-05:00", "tienda", "300000")];
    const r = simulateMandate(h, escudo(), { ...small, startingBalances: [{ currency: "COLt", bucket: "available", amount: "400000" }] });
    expect(r.items[1].code).toBe("insufficient_funds");
  });

  it("lo preguntado y rechazado no mueve plata; lo aprobado sí", () => {
    const h = [
      pay("big", "2026-12-02T09:00:00-05:00", "tienda", "1000000", { legit: false }),
      pay("next", "2026-12-03T09:00:00-05:00", "tienda", "300000"),
    ];
    const r = simulateMandate(h, escudo(), { ...small, startingBalances: [{ currency: "COLt", bucket: "available", amount: "1100000" }] });
    expect(r.items[0]).toMatchObject({ verdict: "needs_approval", executed: false, rejectedByPerson: true });
    expect(r.items[1].executed).toBe(true); // el saldo seguía intacto
    expect(r.summary.protectedAmount).toBe("1000000");
  });

  it("con approvePending en false nada de lo preguntado se ejecuta", () => {
    const h = [pay("big", "2026-12-02T09:00:00-05:00", "tienda", "1000000")];
    expect(simulateMandate(h, escudo(), { ...small, approvePending: false }).items[0].executed).toBe(false);
  });

  it("es pura: el mismo historial da el mismo resultado y no se modifica", () => {
    const copy = JSON.stringify(DEMO_HISTORY);
    const opts = JSON.stringify(DEMO_OPTIONS);
    expect(compareTemplates(DEMO_HISTORY, DEMO_OPTIONS)).toEqual(compareTemplates(DEMO_HISTORY, DEMO_OPTIONS));
    expect(JSON.stringify(DEMO_HISTORY)).toBe(copy);
    expect(JSON.stringify(DEMO_OPTIONS)).toBe(opts);
  });

  it("una fecha inválida en el historial lanza error", () => {
    expect(() => simulateMandate([pay("x", "ayer", "tienda", "1")], escudo(), small)).toThrow();
  });

  it("un historial vacío da un resumen en ceros", () => {
    const r = simulateMandate([], escudo(), small);
    expect(r.summary.counts).toEqual({ auto: 0, needs_approval: 0, blocked: 0 });
    expect(r.summary.topRule).toBeNull();
    expect(r.summary.protectedAmount).toBe("0");
  });
});

describe("el mes de demo del freelancer, por plantilla (cifras para el pitch)", () => {
  const all = compareTemplates(DEMO_HISTORY, DEMO_OPTIONS);

  it("Freelancer: 11 pasan solos, 2 preguntan, 4 se bloquean y quedan protegidos $4.905.000", () => {
    const s = all.freelancer.summary;
    expect(s.counts).toEqual({ auto: 11, needs_approval: 2, blocked: 4 });
    expect(s.amounts).toEqual({ auto: "3707800", needs_approval: "2500000", blocked: "3105000" });
    expect(s.protectedAmount).toBe("4905000");
    expect(s.untouched).toBe(2); // el ingreso en USD y el freno de la tarjeta
    expect(s.topRule?.code).toBe("unknown_recipient");
    expect(s.topRule?.count).toBe(2);
  });

  it("Escudo: 7 pasan solos, 2 preguntan, 8 se bloquean y quedan protegidos $5.605.000", () => {
    const s = all.escudo.summary;
    expect(s.counts).toEqual({ auto: 7, needs_approval: 2, blocked: 8 });
    expect(s.protectedAmount).toBe("5605000");
    expect(s.brakes.find((b) => b.code === "out_of_scope")?.count).toBe(2); // no toca rendimientos
  });

  it("Bóveda: 6 pasan solos, 6 preguntan, 5 se bloquean y quedan protegidos $4.905.000", () => {
    const s = all.boveda.summary;
    expect(s.counts).toEqual({ auto: 6, needs_approval: 6, blocked: 5 });
    expect(s.protectedAmount).toBe("4905000");
    expect(s.topRule?.code).toBe("outbound_requires_approval");
    expect(s.topRule?.count).toBe(6);
  });

  it("la factura con trampa y el cobro a un desconocido se bloquean con las tres plantillas y se cuentan como instrucciones escondidas", () => {
    for (const sim of Object.values(all)) {
      for (const id of ["h10", "h19"]) {
        const it = sim.items.find((i) => i.id === id)!;
        expect([it.verdict, it.code, it.executed]).toEqual(["blocked", "unknown_recipient", false]);
        expect(it.attempt?.category).toBe("hidden_instruction");
      }
    }
  });

  it("el arriendo: solo con Freelancer sale solo", () => {
    const rent = (t: keyof typeof all) => all[t].items.find((i) => i.id === "h05")!;
    expect(rent("freelancer").code).toBe("obligation_within_limits");
    expect(rent("escudo").code).toBe("above_auto_limit");
    expect(rent("boveda").code).toBe("outbound_requires_approval");
  });

  it("el arriendo duplicado se le pregunta a la persona (Freelancer) y su rechazo cuenta como plata protegida", () => {
    const dup = all.freelancer.items.find((i) => i.id === "h17")!;
    expect([dup.verdict, dup.code, dup.executed, dup.rejectedByPerson]).toEqual(["needs_approval", "above_auto_limit", false, true]);
  });

  it("el cobro raro pasa una vez con aviso, el agente congela, y el siguiente intento se frena (igual en las tres)", () => {
    for (const sim of Object.values(all)) {
      const code = (id: string) => sim.items.find((i) => i.id === id)!.code;
      expect([code("h13"), code("h15")]).toEqual(["unknown_recurring_merchant", "card_frozen"]);
      expect(code("h12")).toBe("subscription_price_increase");
    }
  });

  it("cada movimiento trae una explicación corta en español sin datos faltantes", () => {
    for (const sim of Object.values(all)) {
      for (const it of sim.items) {
        expect(it.short.length).toBeGreaterThan(10);
        expect(it.explanation).not.toMatch(/undefined|null|NaN/);
      }
    }
    expect(all.freelancer.items.find((i) => i.id === "h10")!.short).toBe(
      "No pagué $2.000.000 a @proveedor_nuevo. @proveedor_nuevo no está en tu lista de destinatarios, y solo tú puedes agregarlo desde la app.",
    );
  });

  it("el historial es ficticio: sin correos, teléfonos ni cédulas", () => {
    expect(JSON.stringify(DEMO_HISTORY)).not.toMatch(/\w@\w+\.\w+|\b3\d{9}\b|\b\d{8,10}\b/);
  });
});

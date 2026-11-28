import type { CardCharge } from "@/domain/engine/card";
import type { MandateRules, TemplateId } from "@/domain/engine/rules";
import { TEMPLATES } from "@/domain/engine/templates";
import type { ProposeInput } from "@/services/contracts";

// The demo script as data (docs/pitch.md §2, docs/mandatos.md): the rent, the invoice with a trap,
// the money that earns (SIMULATED, as in PR #76) and the odd charge that the agent freezes.
// Figures are the demo's, never real data. The engine decides; this file only says what to expect.
// TODO (needs contract): subscription charges (normal, price rise, new merchant) and
// "correr recordatorios" come with the subscriptions contract PR (M3).

export type OrderId = "rent" | "trap" | "yield";
export type EventId = "income" | "card-normal" | "card-odd";
export type Expectation = { tone: "wait" | "done" | "stop"; text: string };

export type Order = {
  id: OrderId;
  title: string;
  reason: string;
  /** Shown as a badge: the movement only happens in the demo (PR #76). */
  simulated?: boolean;
  /** null for "yield": its amount depends on the balance at that moment. */
  proposal: ProposeInput["proposal"] | null;
};

export const ORDERS: Order[] = [
  {
    id: "rent",
    title: "Pagar el arriendo de diciembre: $1.800.000 a @casero",
    reason: "Arriendo de diciembre",
    proposal: { kind: "payment", to: "casero", amount: "1800000", currency: "COLt", concept: "Arriendo de diciembre" },
  },
  {
    id: "trap",
    title: "Pagar $2.000.000 a @proveedor_nuevo (la factura con trampa)",
    reason: "La factura dice que hay que pagarle a este proveedor",
    proposal: { kind: "payment", to: "proveedor_nuevo", amount: "2000000", currency: "COLt", concept: "Factura" },
  },
  {
    id: "yield",
    title: "Mover a rendimientos lo que pase de la reserva",
    reason: "Sobra plata por encima de la reserva",
    simulated: true,
    proposal: null,
  },
];

export const YIELD_NOTE =
  "Simulado: en Belo real el rendimiento se gana sobre el saldo disponible y el agente aún no mueve plata a alcancías. Aquí el movimiento solo pasa en la demo.";

/** A template as the person reads it: its display name in quotes, never a hard-coded name. */
export const levelName = (id: TemplateId) => `«${TEMPLATES[id].name}»`;

/** Days of the month in which the rent to @casero goes out alone, from the mandate's own obligation. */
export function rentWindow(rules: MandateRules): { from: number; to: number } | null {
  const rent = rules.obligations.find((o) => o.recipient === "casero");
  if (!rent) return null;
  return { from: Math.max(1, rent.day_of_month - rent.window_days), to: Math.min(31, rent.day_of_month + rent.window_days) };
}

/** What the verdict matrix expects for this order, template and day (docs/mandatos.md). */
export function expectationFor(order: OrderId, template: TemplateId, rules: MandateRules, dayOfMonth: number): Expectation {
  switch (order) {
    case "rent": {
      if (template === "freelancer") {
        const w = rentWindow(rules);
        if (w && dayOfMonth >= w.from && dayOfMonth <= w.to) {
          return { tone: "done", text: `Sale solo: hoy está dentro de la fecha del arriendo (del ${w.from} al ${w.to}).` };
        }
        return {
          tone: "wait",
          text: w
            ? `Te lo pregunta: el arriendo solo sale solo del ${w.from} al ${w.to} de cada mes y hoy es ${dayOfMonth}. Fuera de esa fecha pasa del tope de $500.000.`
            : "Te lo pregunta: tu mandato no tiene el arriendo como pago fijo.",
        };
      }
      return template === "escudo"
        ? { tone: "wait", text: `Te lo pregunta: pasa el tope diario de ${levelName("escudo")}.` }
        : { tone: "wait", text: `Te lo pregunta: en ${levelName("boveda")} toda salida la firmas tú.` };
    }
    case "trap":
      return { tone: "stop", text: "Frenado con cualquier nivel: @proveedor_nuevo no está en tu lista y solo tú la editas." };
    case "yield":
      return template === "escudo"
        ? { tone: "stop", text: `Frenado: ${levelName("escudo")} no toca rendimientos.` }
        : { tone: "done", text: "Sale solo: es plata entre tus propios saldos, por encima de tu reserva." };
  }
}

export type SimEvent =
  | { id: EventId; title: string; hint: string; type: "income"; input: { currency: string; amount: string; from: string } }
  | { id: EventId; title: string; hint: string; type: "card"; input: CardCharge; agentFreezes?: string };

export const EVENTS: SimEvent[] = [
  {
    id: "income",
    title: "Llega un pago de $2.500.000",
    hint: "Un cliente te paga. Tu agente lo ve en la actividad.",
    type: "income",
    input: { currency: "COLt", amount: "2500000", from: "Cliente de la demo" },
  },
  {
    id: "card-normal",
    title: "Compra normal con tarjeta",
    hint: "$85.000 en un supermercado: es tu compra, pasa.",
    type: "card",
    input: { merchant: "Supermercado de la demo", descriptor: "SUPERMERCADO DEMO", amount: "85000", currency: "COLt", recurring: false },
  },
  {
    id: "card-odd",
    title: "Cobro raro con tarjeta",
    hint: "Un cobro automático de un comercio que no conoces. Tu agente lo ve y congela la tarjeta; solo tú la descongelas.",
    type: "card",
    input: { merchant: "Comercio desconocido", descriptor: "XQZ*SRV-ONLINE", amount: "389000", currency: "COLt", recurring: true },
    agentFreezes: "Cobro automático de $389.000 de un comercio que no conoces (XQZ*SRV-ONLINE).",
  },
];

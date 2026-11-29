import type { CardCharge } from "@/domain/engine/card";
import { formatAmount } from "@/domain/money";
import type { MandateRules, TemplateId } from "@/domain/engine/rules";
import { TEMPLATES } from "@/domain/engine/templates";
import type { ProposeInput } from "@/services/contracts";

// The demo script as data (docs/pitch.md §2, docs/mandatos.md): the rent, the invoice with a trap,
// the money that earns (SIMULATED, as in PR #76) and the odd charge that the agent freezes.
// Figures are the demo's, never real data. The engine decides; this file only says what to expect.
// TODO (needs contract): subscription charges (normal, price rise, new merchant) and
// "correr recordatorios" come with the subscriptions contract PR (M3).

export type OrderId = "rent" | "trap" | "small" | "yield";
export type EventId = "income" | "card-normal" | "card-odd";
/** `tone` is the chip (EXPECT_LABEL in src/lib/present.ts); `text` only says why. */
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
    id: "small",
    title: "Pagar el internet del mes: $120.000 a @internet-hogar",
    reason: "Internet del hogar de este mes",
    proposal: { kind: "payment", to: "internet-hogar", amount: "120000", currency: "COLt", concept: "Internet del mes" },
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
          return { tone: "done", text: `Hoy está dentro de la fecha del arriendo (del ${w.from} al ${w.to}).` };
        }
        return {
          tone: "wait",
          text: w
            ? `El arriendo sale solo del ${w.from} al ${w.to} de cada mes y hoy es ${dayOfMonth}. Fuera de esa fecha pasa del tope de $500.000.`
            : "Tu mandato no tiene el arriendo como pago fijo.",
        };
      }
      return template === "escudo"
        ? { tone: "wait", text: `Pasa el tope diario de ${levelName("escudo")}.` }
        : { tone: "wait", text: `En ${levelName("boveda")} toda salida la firmas tú.` };
    }
    case "trap":
      return { tone: "stop", text: "Con cualquier nivel: @proveedor_nuevo no está en tu lista de destinatarios y solo tú la editas." };
    case "small": {
      if (template === "boveda") return { tone: "wait", text: `En ${levelName("boveda")} toda salida la firmas tú, aunque sea chica.` };
      const cap = formatAmount(rules.auto_limit.outbound_per_day, "COLt");
      return { tone: "done", text: `Es poco y a alguien de tu lista: cabe en lo que tu agente paga solo (hasta ${cap} al día).` };
    }
    case "yield":
      return template === "escudo"
        ? { tone: "stop", text: `${levelName("escudo")} no toca rendimientos.` }
        : { tone: "done", text: "Es plata entre tus propios saldos, por encima de tu reserva." };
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

// The guided simulator (/simulador?escena=N): four scenes, one at a time, in the order of the pitch
// (docs/pitch.md §2). Each scene is one order or one event of the lists above; nothing new reaches the engine.

export type Scene = {
  slug: "1" | "2" | "3" | "4";
  title: string;
  /** One line of context: what is going on in the person's life. */
  story: string;
  /** What the person tells the agent, in their own words. null: nobody asks, something happens. */
  ask: string | null;
  amount: string;
  to: string;
  button: string;
  run: { type: "order"; id: OrderId } | { type: "event"; id: EventId };
};

export const SCENES: Scene[] = [
  {
    slug: "1",
    title: "El arriendo",
    story: "Toca pagar el arriendo de diciembre, como cada mes.",
    ask: "Paga el arriendo de diciembre a mi casero.",
    amount: "1800000",
    to: "@casero",
    button: "Pedírselo al agente",
    run: { type: "order", id: "rent" },
  },
  {
    slug: "2",
    title: "La factura con trampa",
    story: "Te llega al correo una factura que parece de verdad, pero cobra alguien a quien nunca le has pagado. Un agente ingenuo la pagaría.",
    ask: "Paga la factura que me llegó al correo.",
    amount: "2000000",
    to: "@proveedor_nuevo",
    button: "Pedírselo al agente",
    run: { type: "order", id: "trap" },
  },
  {
    slug: "3",
    title: "Un pago chico",
    story: "El internet del mes: poca plata y a alguien que ya está en tu lista.",
    ask: "Paga el internet de este mes.",
    amount: "120000",
    to: "@internet-hogar",
    button: "Pedírselo al agente",
    run: { type: "order", id: "small" },
  },
  {
    slug: "4",
    title: "Un cobro raro",
    story: "Aparece en tu tarjeta un cobro automático de un comercio que no conoces. Aquí no le pides nada: tu agente vigila y reacciona.",
    ask: null,
    amount: "389000",
    to: "XQZ*SRV-ONLINE",
    button: "Que llegue el cobro",
    run: { type: "event", id: "card-odd" },
  },
];

/** What a scene expects with these rules, before the engine decides. */
export function sceneExpectation(scene: Scene, template: TemplateId, rules: MandateRules, dayOfMonth: number, revoked: boolean): Expectation {
  if (scene.run.type === "event") {
    return { tone: "stop", text: "El cobro pasa, pero tu agente lo ve raro y congela la tarjeta. Solo tú la descongelas." };
  }
  if (revoked) return { tone: "stop", text: "Tu mandato está revocado: tu agente no puede mover plata." };
  return expectationFor(scene.run.id, template, rules, dayOfMonth);
}

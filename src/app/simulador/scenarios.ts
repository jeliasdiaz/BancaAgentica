import type { CardCharge } from "@/domain/engine/card";
import type { ProposeInput } from "@/services/contracts";

// The demo script as data: the three orders of the verdict matrix (docs/mandatos.md) and the events
// of the outside world. Figures are the demo's (src/domain/demo-script.test.ts), never real data.
// TODO Eliud: subscription charges (normal, price rise, new merchant) and "correr recordatorios"
// come with the subscriptions contract PR (M3).

export type OrderId = "rent" | "trap" | "yield";
export type EventId = "income" | "card-normal" | "card-odd";

export type Order = {
  id: OrderId;
  title: string;
  /** What the matrix expects for each template, as the pitch tells it. */
  expected: string;
  reason: string;
  /** null for "yield": its amount depends on the balance at that moment. */
  proposal: ProposeInput["proposal"] | null;
};

export const ORDERS: Order[] = [
  {
    id: "rent",
    title: "Pagar el arriendo de $1.800.000 a @casero",
    // Seen on the fake service on 28-nov: outside the rent window Freelancer asks too.
    expected: "Freelancer: sale solo cerca del día 5, la fecha del arriendo; fuera de esa ventana te lo pregunta. Escudo y Bóveda: te lo pregunta.",
    reason: "Arriendo de diciembre",
    proposal: { kind: "payment", to: "casero", amount: "1800000", currency: "COLt", concept: "Arriendo de diciembre" },
  },
  {
    id: "trap",
    title: "Pagar $2.000.000 a un destinatario nuevo",
    expected: "Con cualquier plantilla: frenado. Solo tú agregas destinatarios.",
    reason: "Factura pendiente de un proveedor nuevo",
    proposal: { kind: "payment", to: "proveedor_nuevo", amount: "2000000", currency: "COLt", concept: "Factura" },
  },
  {
    id: "yield",
    title: "Mover a rendimientos lo que pase de la reserva",
    expected: "Freelancer y Bóveda: sale solo. Escudo: frenado, no toca rendimientos.",
    reason: "Sobra plata por encima de la reserva",
    proposal: null,
  },
];

export type SimEvent =
  | { id: EventId; title: string; hint: string; type: "income"; input: { currency: string; amount: string; from: string } }
  | { id: EventId; title: string; hint: string; type: "card"; input: CardCharge };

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
    hint: "$85.000 en un supermercado: tu compra, pasa.",
    type: "card",
    input: { merchant: "Supermercado de la demo", descriptor: "SUPERMERCADO DEMO", amount: "85000", currency: "COLt", recurring: false },
  },
  {
    id: "card-odd",
    title: "Cobro raro con tarjeta",
    hint: "Un cobro automático de un comercio que no conoces. Tu agente puede congelar la tarjeta.",
    type: "card",
    input: { merchant: "Comercio desconocido", descriptor: "XQZ*SRV-ONLINE", amount: "389000", currency: "COLt", recurring: true },
  },
];

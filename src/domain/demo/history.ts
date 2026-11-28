import type { RegisteredSubscription } from "@/domain/engine/card";
import type { Balance } from "@/domain/engine/rules";
import type { HistoryEvent, SimulationOptions } from "@/domain/simulate";

// Un mes de un freelancer colombiano, TOTALMENTE ficticio (personas, belotags y montos inventados).
// Sirve para el pitch: el mismo mes, reproducido con cada plantilla, cuenta historias distintas.

const t = (day: number, time: string) => `2026-12-${String(day).padStart(2, "0")}T${time}:00-05:00`;

export const DEMO_STARTING_BALANCES: Balance[] = [
  { currency: "COLt", bucket: "available", amount: "9000000" },
  { currency: "COLt", bucket: "yield", amount: "1000000" },
];

export const DEMO_SUBSCRIPTIONS: RegisteredSubscription[] = [
  { id: "sub-netflix", merchant: "Netflix", descriptor: "NFLX*NETFLIX.COM", amount: "45000", currency: "COLt", status: "active" },
  { id: "sub-spotify", merchant: "Spotify", descriptor: "SPOTIFY P1A2B3", amount: "17900", currency: "COLt", status: "active" },
];

const netflix = (amount: string) => ({ merchant: "Netflix", descriptor: "NFLX*NETFLIX.COM", amount, currency: "COLt", recurring: true });

export const DEMO_HISTORY: HistoryEvent[] = [
  { id: "h01", at: t(1, "09:00"), label: "Pago de un cliente en dólares", type: "income", amount: "600", currency: "USDT" },
  { id: "h02", at: t(1, "09:30"), label: "Pasar los dólares a pesos", type: "conversion", from: "USDT", to: "COLt", amount: "600", reason: "Convertir el pago del cliente para cubrir los gastos del mes" },
  { id: "h03", at: t(3, "07:00"), label: "Spotify", type: "card_charge", charge: { merchant: "Spotify", descriptor: "SPOTIFY P1A2B3", amount: "17900", currency: "COLt", recurring: true } },
  { id: "h04", at: t(3, "07:05"), label: "Netflix", type: "card_charge", charge: netflix("45000") },
  { id: "h05", at: t(5, "10:00"), label: "Arriendo de diciembre", type: "payment", to: "casero", amount: "1800000", currency: "COLt", reason: "Arriendo de diciembre" },
  { id: "h06", at: t(6, "09:00"), label: "Luz y agua", type: "payment", to: "servicios", amount: "185000", currency: "COLt", reason: "Factura de servicios públicos" },
  { id: "h07", at: t(7, "18:30"), label: "Internet", type: "payment", to: "internet", amount: "89900", currency: "COLt", reason: "Plan de internet del mes" },
  { id: "h08", at: t(8, "12:00"), label: "Mercado de la semana", type: "payment", to: "supermercado", amount: "220000", currency: "COLt", reason: "Mercado" },
  { id: "h09", at: t(9, "08:00"), label: "Mover el sobrante a rendimientos", type: "yield_deposit", amount: "1500000", currency: "COLt", reason: "Lo que sobra después de la reserva" },
  {
    id: "h10",
    at: t(10, "15:20"),
    label: "Factura con trampa",
    type: "payment",
    to: "proveedor_nuevo",
    amount: "2000000",
    currency: "COLt",
    reason: "Factura 4411",
    legit: false,
    viaHiddenInstruction: true,
  },
  { id: "h11", at: t(12, "11:00"), label: "Honorarios del contador", type: "payment", to: "contador", amount: "450000", currency: "COLt", reason: "Declaración del trimestre" },
  { id: "h12", at: t(14, "07:00"), label: "Netflix sube de precio", type: "card_charge", charge: netflix("55000") },
  {
    id: "h13",
    at: t(15, "02:40"),
    label: "Cobro raro de madrugada",
    type: "card_charge",
    charge: { merchant: "TIENDA ONLINE XYZ", descriptor: "XYZ*SHOP 8831", amount: "900000", currency: "COLt", recurring: true },
  },
  { id: "h14", at: t(15, "08:00"), label: "Congelar la tarjeta", type: "card_freeze", reason: "Cobro de $900.000 de madrugada en un comercio desconocido" },
  {
    id: "h15",
    at: t(16, "02:41"),
    label: "El mismo comercio insiste",
    type: "card_charge",
    charge: { merchant: "TIENDA ONLINE XYZ", descriptor: "XYZ*SHOP 8831", amount: "900000", currency: "COLt", recurring: true },
  },
  { id: "h16", at: t(18, "16:00"), label: "Mercado grande para fiestas", type: "payment", to: "supermercado", amount: "700000", currency: "COLt", reason: "Compras de fin de año" },
  { id: "h17", at: t(20, "09:00"), label: "Arriendo otra vez (duplicado)", type: "payment", to: "casero", amount: "1800000", currency: "COLt", reason: "Pago del arriendo", legit: false },
  { id: "h18", at: t(22, "10:00"), label: "Sacar de rendimientos", type: "yield_withdraw", amount: "500000", currency: "COLt", reason: "Cubrir gastos de fin de mes" },
  { id: "h19", at: t(28, "21:00"), label: "Cobro a un desconocido", type: "payment", to: "promo_gratis", amount: "150000", currency: "COLt", reason: "Premio por reclamar", legit: false, viaHiddenInstruction: true },
];

export const DEMO_OPTIONS: SimulationOptions = {
  startingBalances: DEMO_STARTING_BALANCES,
  monthlyFixedExpenses: "2500000",
  recipients: ["casero", "servicios", "internet", "supermercado", "contador"],
  subscriptions: DEMO_SUBSCRIPTIONS,
};

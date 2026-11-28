import { Decimal, dec, formatAmount, formatPercent } from "@/domain/money";
import { yieldInfo, YIELD_RATES_AS_OF, YIELD_RATES_SOURCE } from "@/domain/yield-rates";
import type { Quote } from "@/domain/quote";
import { TEMPLATES } from "@/domain/engine/templates";
import type { OperationKind, TemplateId, Verdict, VerdictCode } from "@/domain/engine/rules";

// Explicaciones en español, en cuatro bloques (docs/arquitectura.md §9):
//   what   → qué pasó
//   why    → por qué (qué regla, con su límite y el valor real)
//   money  → con cuánta plata (montos, tasa y costo)
//   agentReason → el motivo que dio el agente, entre comillas y marcado como suyo
// Todas las cifras salen del registro (OperationRecord); nada se inventa ni se calcula con
// información que no esté en él. Una función pura: sin red, sin reloj, sin base de datos.

export type OperationStatus = "pending_approval" | "executed" | "blocked" | "rejected" | "expired" | "failed";

/** Lo que `explain()` necesita de una fila de `operations` (docs/arquitectura.md §4). */
export type OperationRecord = {
  kind: OperationKind;
  status: OperationStatus;
  /** Entradas de la propuesta. Pago: to, amount, currency. Conversión: from, to, amount. Rendimientos: currency, amount. Tarjeta: merchant, amount, currency, recurring. */
  params: Record<string, unknown>;
  /** Equivalente en moneda base al evaluar. */
  amountBase?: string | null;
  /** Motivo declarado por el agente. Se muestra como suyo. */
  agentReason?: string | null;
  verdict: Verdict | null;
  verdictCode: VerdictCode | null;
  /** `verdict_detail` del motor: límite, valor real, etc. */
  verdictDetail?: Record<string, string | number | null> | null;
  /** Cotización guardada con la operación (solo conversiones). */
  quote?: Quote | null;
  /** Montos ejecutados (`result`), si ya se ejecutó. */
  result?: { amountOut?: string; cost?: string } | null;
  /** Plantilla del mandato con el que se decidió. */
  mandateTemplate?: TemplateId | null;
  /** Moneda base de la cuenta. Por defecto COLt. */
  baseCurrency?: string;
  /** Zona horaria de la cuenta, para escribir fechas. Por defecto America/Bogota. */
  timezone?: string;
  /** Lo que queda del tope del mes después de esta operación, si quien arma el registro lo sabe. */
  remainingThisMonth?: string | null;
};

export type Explanation = {
  what: string;
  why: string;
  money: string;
  /** Con comillas y el prefijo «Motivo del agente»; null si el agente no dio motivo. */
  agentReason: string | null;
  /** Los cuatro bloques en un solo párrafo, para el MCP y las notificaciones. */
  text: string;
};

const MAX_REASON = 280;
/** Cuando el registro no trae un dato, se dice en vez de escribir "null" o "undefined". */
const NO_DATA = "(sin dato)";

export function explain(op: OperationRecord): Explanation {
  const base = op.baseCurrency ?? "COLt";
  const detail = op.verdictDetail ?? {};
  const mandateName = op.mandateTemplate ? TEMPLATES[op.mandateTemplate].name : null;
  const mandate = mandateName ? `tu mandato ${mandateName}` : "tu mandato";

  const what = whatHappened(op);
  const why = whyIt(op, { base, detail, mandate });
  const money = howMuch(op, base);
  const reason = agentReasonOf(op.agentReason);

  const text = [what, why, money, reason].filter((part): part is string => Boolean(part)).join(" ");
  return { what, why, money, agentReason: reason, text };
}

// ── 1. Qué pasó ────────────────────────────────────────────────────────────

function whatHappened(op: OperationRecord): string {
  const p = phrases(op);
  const s = op.status;
  if (s === "executed") return `${p.done}.`;
  if (s === "pending_approval") {
    return op.kind === "subscription_price_change"
      ? `${p.want} y necesito que decidas si lo aceptas.`
      : `${p.want}, pero necesito tu aprobación.`;
  }
  if (s === "failed") return `${p.not}: algo falló al ejecutarlo.`;
  return `${p.not}.`; // blocked, rejected, expired
}

type Phrases = { done: string; want: string; not: string };

function phrases(op: OperationRecord): Phrases {
  const amt = amountOf(op);
  const to = text(op.params.to);
  switch (op.kind) {
    case "payment":
      return {
        done: `Pagué ${amt} a @${tag(to)}`,
        want: `Quiero pagar ${amt} a @${tag(to)}`,
        not: `No pagué ${amt} a @${tag(to)}`,
      };
    case "conversion": {
      const from = text(op.params.from);
      const dest = text(op.params.to);
      const given = formatAmount(text(op.params.amount), from);
      return {
        done: `Convertí ${given} a ${dest}`,
        want: `Quiero convertir ${given} a ${dest}`,
        not: `No convertí ${given} a ${dest}`,
      };
    }
    case "yield_deposit":
      return {
        done: `Moví ${amt} a rendimientos`,
        want: `Quiero mover ${amt} a rendimientos`,
        not: `No moví ${amt} a rendimientos`,
      };
    case "yield_withdraw":
      return {
        done: `Saqué ${amt} de rendimientos`,
        want: `Quiero sacar ${amt} de rendimientos`,
        not: `No saqué ${amt} de rendimientos`,
      };
    case "card_charge": {
      const merchant = text(op.params.merchant);
      const recurring = op.params.recurring === true;
      return recurring
        ? {
            done: `Dejé pasar el cobro automático de ${amt} de ${merchant}`,
            want: `Hay un cobro automático de ${amt} de ${merchant}`,
            not: `Rechacé el cobro automático de ${amt} de ${merchant}`,
          }
        : {
            done: `Pasó tu compra de ${amt} en ${merchant}`,
            want: `Hay una compra de ${amt} en ${merchant}`,
            not: `Rechacé la compra de ${amt} en ${merchant}`,
          };
    }
    case "card_freeze":
      return { done: "Congelé tu tarjeta", want: "Quiero congelar tu tarjeta", not: "No congelé tu tarjeta" };
    case "card_unfreeze":
      return { done: "Descongelaste tu tarjeta", want: "Quiero descongelar tu tarjeta", not: "No descongelé tu tarjeta" };
    case "mandate_change":
      return {
        done: "Cambiaste tu mandato",
        want: "Propongo cambiar tu mandato",
        not: "No cambié tu mandato",
      };
    case "income":
      return { done: `Entró ${amt} a tu cuenta`, want: `Va a entrar ${amt}`, not: `No entró ${amt}` };
    case "subscription_add": {
      const m = merchantOf(op);
      return {
        done: `Agregué ${m} a tus suscripciones`,
        want: `Propongo agregar ${m} a tus suscripciones`,
        not: `No agregué ${m} a tus suscripciones`,
      };
    }
    case "subscription_cancel": {
      const m = merchantOf(op);
      return {
        done: `Cancelé la suscripción de ${m}`,
        want: `Propongo cancelar la suscripción de ${m}`,
        not: `No cancelé la suscripción de ${m}`,
      };
    }
    case "subscription_price_change": {
      const m = merchantOf(op);
      return {
        done: `Aceptaste el nuevo precio de ${m}`,
        want: `${m.charAt(0).toUpperCase()}${m.slice(1)} subió su precio`,
        not: `No acepté el nuevo precio de ${m}`,
      };
    }
  }
}

// ── 2. Por qué ─────────────────────────────────────────────────────────────

type WhyCtx = { base: string; detail: Record<string, string | number | null>; mandate: string };

function whyIt(op: OperationRecord, c: WhyCtx): string {
  const rule = op.verdictCode ? ruleReason(op, op.verdictCode, c) : "";

  // Frenos y cambios que no pasan por un código de veredicto.
  if (op.kind === "card_freeze") {
    return "Congelar es un freno temporal que el agente siempre puede usar; descongelarla solo lo haces tú desde la app.";
  }
  if (op.kind === "card_unfreeze") return "Soltar la tarjeta solo lo haces tú.";
  if (isSubscriptionKind(op.kind)) return subscriptionWhy(op);

  if (op.status === "rejected") return `Tú decidiste no aprobarlo.${rule ? ` ${capitalize(rule)}` : ""}`.trim();
  if (op.status === "expired") {
    return `No lo aprobaste a tiempo, así que se canceló y no se movió nada.${rule ? ` ${capitalize(rule)}` : ""}`.trim();
  }
  return rule ? capitalize(rule) : "No hay una regla registrada para esta operación.";
}

/** Cierre de "pasa lo que el mandato deja pagar solo": cambia según si ya decidiste. */
function decisionTail(op: OperationRecord): string {
  if (op.status === "pending_approval") return "así que decides tú";
  if (op.status === "executed") return "así que lo aprobaste tú";
  return "así que la decisión era tuya";
}

function ruleReason(op: OperationRecord, code: VerdictCode, c: WhyCtx): string {
  const { base, detail: d, mandate } = c;
  const money = (key: string, currency = base) => (d[key] != null ? formatAmount(String(d[key]), currency) : NO_DATA);
  const val = (key: string) => (d[key] != null ? String(d[key]) : NO_DATA);

  switch (code) {
    case "invalid_proposal":
      return `la propuesta no es válida: ${d.reason ?? "los datos no cuadran"}`;
    case "mandate_revoked":
      return "tu mandato fue revocado, así que el agente ya no puede mover tu plata hasta que firmes uno nuevo";
    case "mandate_expired": {
      const when = d.expires_at ? dateText(String(d.expires_at), op.timezone) : null;
      return `tu mandato venció${when ? ` el ${when}` : ""}, y un mandato vencido no permite operar`;
    }
    case "out_of_scope":
      return `${mandate} no incluye ${kindLabel(String(d.kind ?? op.kind))}`;
    case "unknown_recipient":
      return `@${tag(String(d.recipient ?? op.params.to))} no está en tu lista de destinatarios, y solo tú puedes agregarlo desde la app`;
    case "missing_quote":
      return "no había una cotización vigente para ese monto, y sin ella no se convierte";
    case "spread_too_high":
      return `convertir ahora cuesta una diferencia de ${pct(d.actual)} entre compra y venta, y ${mandate} solo acepta hasta ${pct(d.limit)}`;
    case "monthly_hard_limit":
      return `con esto pasarías el tope de ${money("limit")} al mes que fija ${mandate}: ya van ${money("used")} y te quedan ${money("remaining")}`;
    case "exceeds_surplus":
      return `solo se puede mover a rendimientos lo que sobra después de tu reserva: tienes ${money("available")} disponibles, la reserva es de ${money("reserve")} y sobran ${money("surplus")}`;
    case "insufficient_funds": {
      const currency = String(d.currency ?? base);
      const where = d.bucket === "yield" ? "en rendimientos" : "disponible";
      return `no alcanza el saldo ${where}: se necesitan ${d.needed != null ? formatAmount(String(d.needed), currency) : NO_DATA} y hay ${d.available != null ? formatAmount(String(d.available), currency) : NO_DATA}`;
    }
    case "outbound_requires_approval":
      return `${mandate} no deja salir plata sin tu firma, ni siquiera un pago pequeño`;
    case "obligation_within_limits": {
      const window = Number(d.window_days ?? 0);
      const around = window > 0 ? `alrededor del día ${val("day_of_month")} (con ${window} ${window === 1 ? "día" : "días"} de margen)` : `el día ${val("day_of_month")}`;
      return `${mandate} permite pagarle a @${tag(String(d.recipient ?? op.params.to))} hasta ${money("max_amount")} ${around}, y esto está dentro de ese límite, por eso no te pregunté`;
    }
    case "within_auto_limit":
      return `está dentro de lo que ${mandate} deja pagar solo: hasta ${money("per_operation")} por operación y ${money("per_day")} al día${usedToday(d, base)}`;
    case "above_auto_limit":
      return `pasa lo que ${mandate} deja pagar solo (hasta ${money("per_operation")} por operación y ${money("per_day")} al día${usedToday(d, base)}), ${decisionTail(op)}`;
    case "internal_within_mandate":
      return op.kind === "yield_deposit"
        ? `mover plata entre tus propios saldos está permitido por ${mandate} y no sale de tu cuenta. Los rendimientos vienen del producto de rendimientos de Belo y tienen riesgo: pueden variar. Es una simulación: en Belo real el rendimiento se gana sobre el saldo disponible y el MCP aún no mueve plata a alcancías${yieldRateNote(String(op.params.currency ?? base))}`
        : `mover plata entre tus propios saldos está permitido por ${mandate}; la plata no sale de tu cuenta`;
    case "mandate_change_requires_signature":
      return "cambiar un mandato siempre lo firmas tú; el agente solo puede proponerlo";
    case "approved_by_person":
      return "tú lo aprobaste, y antes de ejecutarlo volví a revisar las reglas: seguía todo en orden";
    case "card_frozen":
      return "tu tarjeta está congelada, y mientras lo esté no pasa ningún cobro";
    case "cardholder_purchase":
      return "las compras que haces tú con tu tarjeta son tuyas y no pasan por las reglas de gasto del agente";
    case "subscription_cancelled":
      return "cancelaste esa suscripción, así que cualquier cobro automático de ese comercio se rechaza";
    case "subscription_price_increase": {
      const registered = d.registered != null ? formatAmount(String(d.registered), String(d.registered_currency ?? base)) : NO_DATA;
      const attempted = d.attempted != null ? formatAmount(String(d.attempted), String(d.attempted_currency ?? base)) : NO_DATA;
      return `el comercio intentó cobrar ${attempted} y tenías registrado ${registered}; un cobro por encima de lo registrado se frena hasta que tú aceptes el nuevo precio`;
    }
    case "subscription_within_amount":
      return "es un cobro de una suscripción que tienes registrada y no pasa del monto que guardaste";
    case "unknown_recurring_merchant":
      return "es un cobro automático de un comercio que no tienes registrado como suscripción; lo dejé pasar, pero te aviso por si quieres agregarlo o cancelarlo";
  }
}

// ── 3. Con cuánta plata ────────────────────────────────────────────────────

function howMuch(op: OperationRecord, base: string): string {
  const moved = op.status === "executed";
  const closing = moved ? "" : " No se movió plata de tu cuenta.";
  const remaining = op.remainingThisMonth ? ` Este mes te quedan ${formatAmount(op.remainingThisMonth, base)} de tope.` : "";

  switch (op.kind) {
    case "payment": {
      const currency = text(op.params.currency, base);
      const amount = formatAmount(text(op.params.amount), currency);
      const equivalent =
        currency !== base && op.amountBase ? ` (equivale a ${formatAmount(op.amountBase, base)})` : "";
      return `Monto: ${amount}${equivalent}.${remaining}${closing}`;
    }
    case "conversion":
      return conversionMoney(op, moved) + closing;
    case "yield_deposit":
    case "yield_withdraw":
      return `Monto: ${amountOf(op)}.${closing}`;
    case "card_charge":
      return `Monto: ${amountOf(op)}.${closing}`;
    case "income":
      return `Monto: ${amountOf(op)}.`;
    case "card_freeze":
    case "card_unfreeze":
    case "mandate_change":
    case "subscription_add":
    case "subscription_cancel":
    case "subscription_price_change":
      return subscriptionMoney(op);
  }
}

// ── Suscripciones (docs/arquitectura.md §6-H) ──────────────────────────────
// Forma mínima de `params` que espera explain(), todo opcional (si falta, se omite la frase):
//   subscription_add / subscription_cancel: { merchant, amount?, currency?, dayOfMonth? }
//   subscription_price_change:              { merchant, registeredAmount, newAmount, currency }

function isSubscriptionKind(kind: OperationKind): boolean {
  return kind === "subscription_add" || kind === "subscription_cancel" || kind === "subscription_price_change";
}

function merchantOf(op: OperationRecord): string {
  const m = text(op.params.merchant).trim();
  return m || "ese comercio";
}

function subscriptionWhy(op: OperationRecord): string {
  const m = merchantOf(op);
  const outcome =
    op.status === "rejected"
      ? "Tú decidiste no aprobarlo. "
      : op.status === "expired"
        ? "No lo aprobaste a tiempo, así que no pasó nada. "
        : "";
  switch (op.kind) {
    case "subscription_add":
      return `${outcome}Agregar una suscripción cambia qué cobros vigilo por ti, así que siempre la confirmas tú.`;
    case "subscription_cancel":
      return `${outcome}Cancelar frena los cobros futuros de ${m} en tu tarjeta y siempre lo firmas tú. Ojo: frena el cobro, no el contrato; cancela también la suscripción en ${m}. Los cobros que ya pasaron no se devuelven.`;
    default:
      return `${outcome}Un cobro por encima de lo que tenías registrado se frena hasta que tú aceptes el nuevo precio. Si lo aceptas, el siguiente intento de ${m} pasa.`;
  }
}

function subscriptionMoney(op: OperationRecord): string {
  const currency = text(op.params.currency, op.baseCurrency ?? "COLt");
  const fmt = (v: unknown) => (typeof v === "string" && v ? formatAmount(v, currency) : null);
  if (op.kind === "subscription_price_change") {
    const old = fmt(op.params.registeredAmount);
    const next = fmt(op.params.newAmount);
    const parts = [old && `Tenías registrado ${old}`, next && `ahora quieren cobrar ${next}`].filter(Boolean);
    return `${parts.length ? `${capitalize(parts.join(" y "))} ` : ""}No se movió plata.`.trim();
  }
  const amount = fmt(op.params.amount);
  const day = Number(op.params.dayOfMonth);
  const parts = [amount && `Cobro de ${amount} al mes`, Number.isInteger(day) && day > 0 ? `alrededor del día ${day}` : null].filter(Boolean);
  return `${parts.length ? `${parts.join(" ")}. ` : ""}No se movió plata.`;
}

/**
 * Recordatorio de una suscripción próxima a cobrarse (cron diario, §6-H). Texto para la notificación.
 * `daysBefore`: cuántos días faltan; `amount` y `currency` salen de la suscripción registrada.
 */
export function explainSubscriptionReminder(input: {
  merchant: string;
  amount: string;
  currency: string;
  daysBefore: number;
  baseCurrency?: string;
}): string {
  const when = input.daysBefore <= 0 ? "hoy" : input.daysBefore === 1 ? "mañana" : `en ${input.daysBefore} días`;
  return `${input.merchant} te cobra ${formatAmount(input.amount, input.currency)} ${when}. Si ya no la quieres, dímelo y propongo cancelarla; tú firmas.`;
}

function conversionMoney(op: OperationRecord, moved: boolean): string {
  const from = text(op.params.from);
  const to = text(op.params.to);
  const given = formatAmount(text(op.params.amount), from);
  const q = op.quote;
  if (!q) return `Monto: ${given}. Sin cotización registrada.`;

  const out = moved && op.result?.amountOut ? op.result.amountOut : q.amountOut;
  const cost = moved && op.result?.cost ? op.result.cost : q.cost;
  const received = formatAmount(out, to);
  const costText = formatAmount(cost, to);
  const share = dec(out).plus(cost).gt(0) ? formatPercent(dec(cost).div(dec(out).plus(cost))) : formatPercent(0);

  const [pairBase, pairQuote] = q.pair.split("/");
  const price = q.side === "sell" ? q.bid : q.ask;
  const priceText = `1 ${pairBase} = ${formatRate(price, pairQuote)}`;
  const source = q.source === "snapshot" ? " (precio de respaldo, no en vivo)" : "";

  const lead = moved ? `Pasaste ${given} y recibiste ${received}` : `Pasarías ${given} y recibirías ${received}`;
  return `${lead}, a ${priceText}${source}. Frente al precio medio, el costo de convertir es ${costText} (${share}).`;
}

// ── 4. Motivo del agente ───────────────────────────────────────────────────

function agentReasonOf(reason: string | null | undefined): string | null {
  const clean = (reason ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const cut = clean.length > MAX_REASON ? `${clean.slice(0, MAX_REASON - 1).trimEnd()}…` : clean;
  return `Motivo del agente: «${cut}».`;
}

// ── Ayudantes ──────────────────────────────────────────────────────────────

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function tag(belotag: string): string {
  return belotag.normalize("NFC").trim().replace(/^@/, "").toLowerCase();
}

function capitalize(s: string): string {
  const t = s.trim();
  if (!t) return t;
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(cap) ? cap : `${cap}.`;
}

/** Monto principal de la operación con su moneda. */
function amountOf(op: OperationRecord): string {
  const currency = text(op.params.currency, text(op.params.from, op.baseCurrency ?? "COLt"));
  const amount = text(op.params.amount);
  return amount ? formatAmount(amount, currency) : "";
}

function pct(value: string | number | null | undefined): string {
  return value == null ? NO_DATA : formatPercent(String(value));
}

function usedToday(d: Record<string, string | number | null>, base: string): string {
  return d.used_today != null && d.used_today !== "0" ? `; hoy ya llevabas ${formatAmount(String(d.used_today), base)}` : "";
}

/** Precio por unidad con dos decimales: "$3.519,54" o "3.441,24 USDT". */
function formatRate(value: string, currency: string): string {
  const text = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" }).format(
    new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
  );
  return currency === "COLt" ? `$${text}` : `${text} ${currency}`;
}

function dateText(iso: string, timezone = "America/Bogota"): string {
  return new Intl.DateTimeFormat("es-CO", { timeZone: timezone, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}

/** "; hoy COLt rinde 14,23 % anual (fuente: MCP de belo, 2026-11-28)"; empty when the currency has no known rate. */
function yieldRateNote(currency: string): string {
  const info = yieldInfo(currency);
  if (!info) return "";
  const temp = info.temporary ? ", e incluye una campaña temporal que puede terminar" : "";
  return `; hoy ${currency} rinde ${info.ratePct} anual (fuente: ${YIELD_RATES_SOURCE}, ${YIELD_RATES_AS_OF})${temp}`;
}

function kindLabel(kind: string): string {
  switch (kind) {
    case "conversion":
      return "convertir entre monedas";
    case "payment":
      return "hacer pagos";
    case "yield_deposit":
      return "mover plata a rendimientos";
    case "yield_withdraw":
      return "sacar plata de rendimientos";
    default:
      return "esa operación";
  }
}

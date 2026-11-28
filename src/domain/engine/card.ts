import { dec, isStorableAmount, toAmount, type Amount } from "@/domain/money";
import type { Balance, Evaluation, Verdict, VerdictCode } from "./rules";

// Cobros con tarjeta: docs/arquitectura.md §5, "Cobros con tarjeta".
// Un datáfono no espera a un humano, así que el veredicto es solo `auto` o `blocked`, en el acto.
// Si conviene preguntarle algo a la persona (subida de precio), el servicio crea una solicitud aparte.
// Los mandatos vigilan al agente y a los cobros automáticos, no las compras de la persona.

export type CardStatus = "active" | "frozen";
export type SubscriptionStatus = "active" | "cancelled";

export type CardCharge = {
  merchant: string;
  /** Texto del extracto, por ejemplo "NFLX*NETFLIX.COM". */
  descriptor: string;
  amount: Amount;
  currency: string;
  /** true: cobro automático que inicia el comercio. false: compra de la persona. */
  recurring: boolean;
};

export type RegisteredSubscription = {
  id: string;
  merchant: string;
  descriptor: string;
  amount: Amount;
  currency: string;
  status: SubscriptionStatus;
};

export type CardChargeInput = {
  charge: CardCharge;
  card: { status: CardStatus };
  subscriptions: RegisteredSubscription[];
  balances: Balance[];
};

export function evaluateCardCharge({ charge, card, subscriptions, balances }: CardChargeInput): Evaluation {
  if (!isStorableAmount(charge.amount)) {
    return result("blocked", "invalid_proposal", 0, { reason: "El monto debe ser un decimal mayor que cero." });
  }

  // 1. Tarjeta congelada: no pasa nada, ni compras ni cobros automáticos.
  if (card.status === "frozen") return result("blocked", "card_frozen", 1, { merchant: charge.merchant });

  // Sin saldo no hay cobro (la tabla de los docs no lo nombra; el saldo nunca queda negativo).
  const available = balances
    .filter((b) => b.currency === charge.currency && b.bucket === "available")
    .reduce((acc, b) => acc.plus(b.amount), dec(0));
  if (available.lt(charge.amount)) {
    return result("blocked", "insufficient_funds", 0, {
      currency: charge.currency,
      needed: charge.amount,
      available: toAmount(available),
    });
  }

  // 2. Compra de la persona: es suya, no pasa por reglas de gasto.
  if (!charge.recurring) return result("auto", "cardholder_purchase", 2, { merchant: charge.merchant });

  const matches = subscriptions.filter((s) => sameMerchant(s, charge));
  const active = matches.find((s) => s.status === "active");

  // 3. Cobro automático de un comercio con la suscripción cancelada.
  if (!active && matches.length > 0) {
    return result("blocked", "subscription_cancelled", 3, { merchant: charge.merchant, subscription_id: matches[0].id });
  }

  if (active) {
    const detail = {
      merchant: active.merchant,
      subscription_id: active.id,
      registered: active.amount,
      registered_currency: active.currency,
      attempted: charge.amount,
      attempted_currency: charge.currency,
    };
    // 4. Por encima del monto registrado (o en otra moneda, que no se puede comparar): se frena.
    if (active.currency !== charge.currency || dec(charge.amount).gt(active.amount)) {
      return result("blocked", "subscription_price_increase", 4, detail);
    }
    // 5. Dentro del monto registrado.
    return result("auto", "subscription_within_amount", 5, detail);
  }

  // 6. Comercio sin suscripción registrada: pasa, con aviso.
  return result("auto", "unknown_recurring_merchant", 6, { merchant: charge.merchant, descriptor: charge.descriptor });
}

function result(verdict: Verdict, code: VerdictCode, rule: number, detail: Evaluation["detail"]): Evaluation {
  return { verdict, code, rule, detail };
}

const normalize = (s: string) => s.trim().toLowerCase();

function sameMerchant(s: RegisteredSubscription, c: CardCharge): boolean {
  return normalize(s.merchant) === normalize(c.merchant) || normalize(s.descriptor) === normalize(c.descriptor);
}

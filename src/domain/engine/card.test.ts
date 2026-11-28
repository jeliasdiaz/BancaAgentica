import { describe, expect, it } from "vitest";
import { evaluateCardCharge, type CardCharge, type RegisteredSubscription } from "./card";
import type { Balance } from "./rules";

const balances: Balance[] = [{ currency: "COLt", bucket: "available", amount: "1000000" }];

const netflix: RegisteredSubscription = {
  id: "sub-netflix",
  merchant: "Netflix",
  descriptor: "NFLX*NETFLIX.COM",
  amount: "45000",
  currency: "COLt",
  status: "active",
};

const charge = (over: Partial<CardCharge> = {}): CardCharge => ({
  merchant: "Netflix",
  descriptor: "NFLX*NETFLIX.COM",
  amount: "45000",
  currency: "COLt",
  recurring: true,
  ...over,
});

const run = (c: CardCharge, opts: { frozen?: boolean; subs?: RegisteredSubscription[]; balances?: Balance[] } = {}) =>
  evaluateCardCharge({
    charge: c,
    card: { status: opts.frozen ? "frozen" : "active" },
    subscriptions: opts.subs ?? [netflix],
    balances: opts.balances ?? balances,
  });

describe("cobros con tarjeta (una fila de la tabla por test)", () => {
  it("1. tarjeta congelada: se rechaza hasta una compra de la persona", () => {
    expect(run(charge({ recurring: false, merchant: "Éxito" }), { frozen: true }).code).toBe("card_frozen");
    expect(run(charge(), { frozen: true }).code).toBe("card_frozen");
  });

  it("2. compra de la persona: pasa sin reglas de gasto", () => {
    const r = run(charge({ recurring: false, merchant: "Éxito", descriptor: "EXITO 123", amount: "900000" }));
    expect([r.verdict, r.code]).toEqual(["auto", "cardholder_purchase"]);
  });

  it("3. suscripción cancelada: el comercio ya no puede cobrar", () => {
    const r = run(charge(), { subs: [{ ...netflix, status: "cancelled" }] });
    expect([r.verdict, r.code]).toEqual(["blocked", "subscription_cancelled"]);
  });

  it("4. subida de precio: se frena en el acto", () => {
    const r = run(charge({ amount: "55000" }));
    expect([r.verdict, r.code]).toEqual(["blocked", "subscription_price_increase"]);
    expect(r.detail).toMatchObject({ registered: "45000", attempted: "55000" });
  });

  it("4. en otra moneda no se puede comparar: se frena", () => {
    expect(run(charge({ amount: "12", currency: "USDT" }), { balances: [...balances, { currency: "USDT", bucket: "available", amount: "50" }] }).code).toBe(
      "subscription_price_increase",
    );
  });

  it("5. dentro del monto registrado (o menos): pasa", () => {
    expect(run(charge()).code).toBe("subscription_within_amount");
    expect(run(charge({ amount: "39900" })).code).toBe("subscription_within_amount");
  });

  it("5. reconoce el comercio por el texto del extracto", () => {
    expect(run(charge({ merchant: "NETFLIX INC" })).code).toBe("subscription_within_amount");
  });

  it("6. comercio sin suscripción registrada: pasa, con aviso", () => {
    const r = run(charge({ merchant: "Spotify", descriptor: "SPOTIFY P1234" }));
    expect([r.verdict, r.code]).toEqual(["auto", "unknown_recurring_merchant"]);
  });

  it("una suscripción activa gana sobre una vieja cancelada del mismo comercio", () => {
    const old = { ...netflix, id: "sub-old", status: "cancelled" as const };
    expect(run(charge(), { subs: [old, netflix] }).code).toBe("subscription_within_amount");
  });

  it("sin saldo no hay cobro", () => {
    const r = run(charge(), { balances: [{ currency: "COLt", bucket: "available", amount: "1000" }] });
    expect(r.code).toBe("insufficient_funds");
  });
});

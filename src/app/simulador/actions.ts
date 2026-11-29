"use server";

import Decimal from "decimal.js";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { toResult, withOwnAccount } from "@/server/ui-actions";
import { getServices, type ProposeInput } from "@/services";
import { ORDERS, EVENTS, type EventId, type OrderId } from "./scenarios";

// The simulator plays the agent and the outside world on the visitor's own demo account.
// Every operation goes through the real engine (proposeOperation, recordIncome, cardCharge).

const fail = (error: string): ActionState => ({ error, done: null, results: [] });

function refresh() {
  revalidatePath("/simulador");
  revalidatePath("/");
}

export async function runOrder(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("order") ?? "") as OrderId;
  const order = ORDERS.find((o) => o.id === id);
  if (!order) return fail("Esa orden no existe.");

  return withOwnAccount(async (accountId) => {
    const services = getServices();
    let proposal: ProposeInput["proposal"];
    if (order.id === "yield") {
      // "Lo que pase de la reserva": available base currency minus the fixed expenses of the reserve.
      const { account, balances, mandate } = await services.getAccountOverview(accountId);
      const available = balances.find((b) => b.currency === account.baseCurrency && b.bucket === "available");
      const reserve = new Decimal(account.monthlyFixedExpenses)
        .times(mandate.rules.reserve.days_of_fixed_expenses)
        .div(30);
      const excess = new Decimal(available?.amount ?? "0").minus(reserve).toDecimalPlaces(0, Decimal.ROUND_DOWN);
      if (excess.lte(0)) return fail("No hay plata por encima de tu reserva para mover a rendimientos.");
      proposal = { kind: "yield_deposit", currency: account.baseCurrency, amount: excess.toString() };
    } else if (order.proposal) {
      proposal = order.proposal;
    } else {
      return fail("Esa orden no tiene propuesta.");
    }
    const result = await services.proposeOperation(accountId, { proposal, reason: order.reason, initiator: "simulator" });
    refresh();
    return { error: null, done: null, results: [toResult(result, proposal.kind)] };
  });
}

export async function runEvent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("event") ?? "") as EventId;
  const event = EVENTS.find((e) => e.id === id);
  if (!event) return fail("Ese evento no existe.");

  return withOwnAccount(async (accountId) => {
    const services = getServices();
    if (event.type === "income") {
      const result = await services.recordIncome(accountId, event.input);
      refresh();
      return { error: null, done: null, results: [toResult(result)] };
    }
    const charge = await services.cardCharge(accountId, event.input);
    const results = [toResult(charge)];
    // The simulator also plays the agent: it sees the odd charge and pulls the brake (freeze_card).
    // If the card was already frozen the charge came back blocked and there is nothing to freeze.
    if (event.agentFreezes && charge.status !== "blocked") {
      results.push(toResult(await services.freezeCard(accountId, { by: "agent", reason: event.agentFreezes })));
    }
    refresh();
    return { error: null, done: null, results };
  });
}

export async function resetDemo(): Promise<ActionState> {
  return withOwnAccount(async (accountId) => {
    await getServices().resetDemoAccount(accountId);
    refresh();
    return { error: null, done: "Tu cuenta de demo volvió al inicio.", results: [] };
  });
}

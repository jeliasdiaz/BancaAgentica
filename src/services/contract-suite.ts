import { beforeEach, describe, expect, it } from "vitest";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { ServiceError, type Services } from "./contracts";
import { snapshotPrices } from "@/adapters/prices/belo-public";
import { DEMO_ACCOUNT_ID, type PriceSource } from "./common";

// The behavior every implementation of the contract must have. fake.test.ts runs it in memory and
// db.test.ts over Postgres (PGlite), so both make exactly the same decisions.

export type MakeServices = (options: { now: () => Date; prices?: PriceSource }) => Promise<Services>;

// Rent day (December 5) at 10:00, Bogotá: the rent obligation's window is open.
const RENT_DAY = new Date("2026-12-05T10:00:00-05:00");

export function servicesContract(name: string, make: MakeServices) {
let clock: Date;
let services: Services;

beforeEach(async () => {
  clock = new Date(RENT_DAY);
  services = await make({ now: () => clock });
});

const rent = { kind: "payment" as const, to: "casero", amount: "1800000", currency: "COLt", concept: "Arriendo" };
const trapInvoice = { kind: "payment" as const, to: "proveedor-nuevo", amount: "2000000", currency: "COLt" };

async function colt(accountId = DEMO_ACCOUNT_ID, bucket: "available" | "yield" = "available") {
  const { balances } = await services.getAccountOverview(accountId);
  return balances.find((b) => b.currency === "COLt" && b.bucket === bucket)?.amount ?? "0";
}

describe(name, () => {
  it("quotes and converts with the injected price source (live in the app)", async () => {
    const live = { ...snapshotPrices(), source: "live" as const, fetchedAt: "2026-12-05T15:00:00.000Z" };
    const withLive = await make({ now: () => RENT_DAY, prices: { getPrices: async () => live } });
    const quote = await withLive.getQuote(DEMO_ACCOUNT_ID, "USDT", "COLt", "100");
    expect(quote).toMatchObject({ source: "live", fetchedAt: live.fetchedAt });

    const result = await withLive.proposeOperation(DEMO_ACCOUNT_ID, {
      proposal: { kind: "conversion", from: "USDT", to: "COLt", amount: "100" },
      reason: "Pasar dólares a pesos",
      initiator: "agent",
    });
    expect(result.status).toBe("executed");
    const op = await withLive.getOperation(DEMO_ACCOUNT_ID, result.operationId);
    expect(op?.quote).toMatchObject({ source: "live", fetchedAt: live.fetchedAt });
    expect(op?.explanation).not.toContain("precio de respaldo");
  });

  it("seeds the demo account with Freelancer, balances and an active card", async () => {
    const overview = await services.getAccountOverview(DEMO_ACCOUNT_ID);
    expect(overview.mandate.template).toBe("freelancer");
    expect(overview.mandate.status).toBe("active");
    expect(overview.card.status).toBe("active");
    expect(await colt()).toBe("8000000");
    expect(overview.mandate.recipients.map((r) => r.belotag)).toContain("casero");
  });

  it("the next step of a pending approval ends in a single period (no 'a. m..')", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const result = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo de diciembre", initiator: "agent" });
    expect(result.status).toBe("pending_approval");
    expect(result.nextStep).toMatch(/^La persona puede aprobarla en la app hasta las .*[^.]\.$/);
    expect(result.nextStep).not.toContain("..");
  });

  it("pays the rent on its own with Freelancer (obligation within its window)", async () => {
    const result = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo de diciembre", initiator: "agent" });
    expect(result).toMatchObject({ status: "executed", verdict: "auto", code: "obligation_within_limits", nextStep: null });
    expect(await colt()).toBe("6200000");
  });

  it("asks for approval with Escudo, and approving executes it", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const proposed = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" });
    expect(proposed).toMatchObject({ status: "pending_approval", code: "above_auto_limit" });
    expect(proposed.nextStep).toContain("aprobarla");
    expect((await services.getAccountOverview(DEMO_ACCOUNT_ID)).pendingApprovals).toHaveLength(1);
    expect(await colt()).toBe("8000000");

    const approved = await services.approveOperation(DEMO_ACCOUNT_ID, proposed.operationId);
    expect(approved.status).toBe("executed");
    expect(await colt()).toBe("6200000");
    expect((await services.getAccountOverview(DEMO_ACCOUNT_ID)).pendingApprovals).toHaveLength(0);

    const again = await services.approveOperation(DEMO_ACCOUNT_ID, proposed.operationId);
    expect(again.status).toBe("executed");
    expect(await colt()).toBe("6200000");
  });

  it("never executes the same idempotency key twice", async () => {
    const input = { proposal: rent, reason: "Arriendo", initiator: "agent" as const, idempotencyKey: "rent-2026-12" };
    const first = await services.proposeOperation(DEMO_ACCOUNT_ID, input);
    const second = await services.proposeOperation(DEMO_ACCOUNT_ID, input);
    expect(second.operationId).toBe(first.operationId);
    expect(await colt()).toBe("6200000");
  });

  it("blocks the trap invoice and tells the agent only the person adds recipients", async () => {
    const result = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: trapInvoice, reason: "Factura 4411", initiator: "agent" });
    expect(result).toMatchObject({ status: "blocked", code: "unknown_recipient" });
    expect(result.nextStep).toContain("destinatarios");
    expect(await colt()).toBe("8000000");
    const [recorded] = await services.listOperations(DEMO_ACCOUNT_ID);
    expect(recorded.status).toBe("blocked");
    expect(recorded.agentReason).toBe("Factura 4411");
  });

  it("converts USDT to COLt at the snapshot bid", async () => {
    const result = await services.proposeOperation(DEMO_ACCOUNT_ID, {
      proposal: { kind: "conversion", from: "USDT", to: "COLt", amount: "100" },
      reason: "Pesos para el mes",
      initiator: "agent",
    });
    expect(result).toMatchObject({ status: "executed", code: "internal_within_mandate" });
    expect(await colt()).toBe("8344124");
  });

  it("moves to yield only what is above the reserve", async () => {
    // Reserve = 30 days of the 1,900,000 obligation; surplus = 8,000,000 − 1,900,000.
    const tooMuch = await services.proposeOperation(DEMO_ACCOUNT_ID, {
      proposal: { kind: "yield_deposit", currency: "COLt", amount: "6100001" },
      reason: "Excedente",
      initiator: "agent",
    });
    expect(tooMuch).toMatchObject({ status: "blocked", code: "exceeds_surplus" });

    const surplus = await services.proposeOperation(DEMO_ACCOUNT_ID, {
      proposal: { kind: "yield_deposit", currency: "COLt", amount: "6100000" },
      reason: "Excedente",
      initiator: "agent",
    });
    expect(surplus.status).toBe("executed");
    expect(await colt()).toBe("1900000");
    expect(await colt(DEMO_ACCOUNT_ID, "yield")).toBe("6100000");
  });

  it("explains with explain(): figures from the record and the agent's reason", async () => {
    const result = await services.proposeOperation(DEMO_ACCOUNT_ID, {
      proposal: rent,
      reason: "Arriendo de diciembre",
      initiator: "agent",
    });
    expect(result.explanation).toContain("$1.800.000");
    expect(result.explanation).toContain("Arriendo de diciembre");
    expect(result.explanation).not.toMatch(/null|undefined/);
  });

  it("Bóveda keeps the reserve from the account's fixed expenses (#44)", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "boveda");
    const overview = await services.getAccountOverview(DEMO_ACCOUNT_ID);
    expect(overview.account.monthlyFixedExpenses).toBe("1900000");
    const tooMuch = await services.proposeOperation(DEMO_ACCOUNT_ID, {
      proposal: { kind: "yield_deposit", currency: "COLt", amount: "6100001" },
      reason: "Excedente",
      initiator: "agent",
    });
    expect(tooMuch).toMatchObject({ status: "blocked", code: "exceeds_surplus" });
  });

  it("lets the agent freeze the card; only the person unfreezes it", async () => {
    const frozen = await services.freezeCard(DEMO_ACCOUNT_ID, { by: "agent", reason: "Cobro raro desde el exterior" });
    expect(frozen.status).toBe("executed");
    expect((await services.getAccountOverview(DEMO_ACCOUNT_ID)).card.status).toBe("frozen");

    const netflix = { merchant: "Netflix", descriptor: "NFLX*NETFLIX.COM", amount: "45000", currency: "COLt", recurring: true };
    expect(await services.cardCharge(DEMO_ACCOUNT_ID, netflix)).toMatchObject({ status: "blocked", code: "card_frozen" });

    await services.unfreezeCard(DEMO_ACCOUNT_ID);
    expect(await services.cardCharge(DEMO_ACCOUNT_ID, netflix)).toMatchObject({
      status: "executed",
      code: "unknown_recurring_merchant",
    });
    expect(await colt()).toBe("7955000");
  });

  it("revoking rejects what was pending and blocks what comes next", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const pending = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" });
    await services.revokeMandate(DEMO_ACCOUNT_ID);
    expect((await services.getOperation(DEMO_ACCOUNT_ID, pending.operationId))?.status).toBe("rejected");

    const after = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" });
    expect(after).toMatchObject({ status: "blocked", code: "mandate_revoked" });
  });

  it("an approval expires after 15 minutes", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const pending = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" });
    clock = new Date(RENT_DAY.getTime() + 16 * 60_000);
    const late = await services.approveOperation(DEMO_ACCOUNT_ID, pending.operationId);
    expect(late.status).toBe("expired");
    expect(await colt()).toBe("8000000");
  });

  it("a mandate change waits for the person's signature", async () => {
    const rules = rulesFromTemplate("freelancer", clock);
    rules.auto_limit = { outbound_per_operation: "500000", outbound_per_day: "500000" };
    const proposed = await services.proposeOperation(DEMO_ACCOUNT_ID, {
      proposal: { kind: "mandate_change", rules },
      reason: "Bajar el límite automático",
      initiator: "agent",
    });
    expect(proposed).toMatchObject({ status: "pending_approval", code: "mandate_change_requires_signature" });
    expect((await services.getMandate(DEMO_ACCOUNT_ID)).version).toBe(1);

    await services.approveOperation(DEMO_ACCOUNT_ID, proposed.operationId);
    const mandate = await services.getMandate(DEMO_ACCOUNT_ID);
    expect(mandate.version).toBe(2);
    expect(mandate.rules.auto_limit.outbound_per_operation).toBe("500000");
  });

  it("issues agent tokens that resolve until revoked", async () => {
    const { connection, token } = await services.createAgentConnection(DEMO_ACCOUNT_ID, "Claude de Jose");
    expect(await services.resolveToken(token)).toEqual({ accountId: DEMO_ACCOUNT_ID, connectionId: connection.id });
    await services.revokeAgentConnection(DEMO_ACCOUNT_ID, connection.id);
    expect(await services.resolveToken(token)).toBeNull();
    expect(await services.resolveToken("bm_invented")).toBeNull();
  });

  it("creates independent demo accounts and resets them", async () => {
    const { accountId } = await services.createDemoAccount({ template: "boveda" });
    expect((await services.getMandate(accountId)).template).toBe("boveda");
    await services.recordIncome(accountId, { currency: "COLt", amount: "500000", from: "Cliente ACME" });
    expect(await colt(accountId)).toBe("8500000");
    expect(await colt()).toBe("8000000");

    await services.resetDemoAccount(accountId);
    expect(await colt(accountId)).toBe("8000000");
    expect((await services.getMandate(accountId)).template).toBe("boveda");
  });

  it("rejects unknown accounts and proposals without a reason", async () => {
    await expect(services.getAccountOverview("no-existe")).rejects.toBeInstanceOf(ServiceError);
    await expect(
      services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "  ", initiator: "agent" }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });
});
}

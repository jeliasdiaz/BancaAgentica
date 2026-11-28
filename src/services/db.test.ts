import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { DEMO_ACCOUNT_ID } from "./common";
import { servicesContract } from "./contract-suite";
import type { Services } from "./contracts";
import { createDbServices, type AnyDb } from "./db";

// The Postgres implementation over PGlite (Postgres in WebAssembly, in memory), with the real
// migrations from drizzle/. Same contract suite as the fake, plus what only a database can show.

const client = new PGlite();
const db = drizzle(client, { schema }) as unknown as AnyDb;

beforeAll(async () => {
  await migrate(drizzle(client, { schema }), { migrationsFolder: "./drizzle" });
}, 60_000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await db.execute(
    sql`truncate accounts, balances, recipients, mandates, agent_connections, operations, movements, cards, subscriptions, notifications cascade`,
  );
});

servicesContract("db services (Postgres)", async (options) => createDbServices({ db, ...options }));

const RENT_DAY = new Date("2026-12-05T10:00:00-05:00");
const rent = { kind: "payment" as const, to: "casero", amount: "1800000", currency: "COLt", concept: "Arriendo" };

describe("db services: what only a database shows", () => {
  let services: Services;
  beforeEach(() => {
    services = createDbServices({ db, now: () => RENT_DAY });
  });

  async function colt(s: Services) {
    const { balances } = await s.getAccountOverview(DEMO_ACCOUNT_ID);
    return balances.find((b) => b.currency === "COLt" && b.bucket === "available")?.amount;
  }

  it("another instance sees the operation right away (the bug of #9)", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const proposed = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" });
    expect(proposed.status).toBe("pending_approval");

    // A second Vercel instance = a second services object over the same database.
    const other = createDbServices({ db, now: () => RENT_DAY });
    const seen = await other.getOperation(DEMO_ACCOUNT_ID, proposed.operationId);
    expect(seen?.status).toBe("pending_approval");
    expect((await other.getAccountOverview(DEMO_ACCOUNT_ID)).pendingApprovals.map((op) => op.id)).toEqual([proposed.operationId]);

    expect((await other.approveOperation(DEMO_ACCOUNT_ID, proposed.operationId)).status).toBe("executed");
    expect(await colt(services)).toBe("6200000");
  });

  it("tokens and sandboxes created on one instance work on another", async () => {
    const { accountId } = await services.createDemoAccount({ template: "boveda" });
    const { token } = await services.createAgentConnection(accountId, "Claude de prueba");
    const other = createDbServices({ db, now: () => RENT_DAY });
    expect(await other.resolveToken(token)).toMatchObject({ accountId });
    expect((await other.getMandate(accountId)).template).toBe("boveda");
  });

  it("the same idempotency key at the same time executes once", async () => {
    const input = { proposal: rent, reason: "Arriendo", initiator: "agent" as const, idempotencyKey: "rent-2026-12" };
    const [a, b] = await Promise.all([
      services.proposeOperation(DEMO_ACCOUNT_ID, input),
      createDbServices({ db, now: () => RENT_DAY }).proposeOperation(DEMO_ACCOUNT_ID, input),
    ]);
    expect(a.operationId).toBe(b.operationId);
    expect(await colt(services)).toBe("6200000");
  });

  it("two payments at the same time never spend the same monthly budget twice", async () => {
    // Freelancer pays the rent obligation up to its max once a month: the second one must not auto-execute.
    const [a, b] = await Promise.all([
      services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" }),
      createDbServices({ db, now: () => RENT_DAY }).proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" }),
    ]);
    expect([a.status, b.status].filter((s) => s === "executed")).toHaveLength(1);
    expect(await colt(services)).toBe("6200000");
  });

  it("every balance change leaves a movement tied to its operation", async () => {
    const paid = await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" });
    const rows = await db.select().from(schema.movements);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ operationId: paid.operationId, currency: "COLt", bucket: "available" });
    expect(Number(rows[0].delta)).toBe(-1800000);
  });

  it("the shared demo account is created only once", async () => {
    const instances = [0, 1, 2].map(() => createDbServices({ db, now: () => RENT_DAY }));
    await Promise.all(instances.map((s) => s.getAccountOverview(DEMO_ACCOUNT_ID)));
    const rows = await db.select().from(schema.accounts);
    expect(rows).toHaveLength(1);
    expect(await colt(services)).toBe("8000000");
  });

  it("reset keeps the connected agents and clears the record", async () => {
    const { token } = await services.createAgentConnection(DEMO_ACCOUNT_ID, "Claude de Jose");
    await services.proposeOperation(DEMO_ACCOUNT_ID, { proposal: rent, reason: "Arriendo", initiator: "agent" });
    await services.resetDemoAccount(DEMO_ACCOUNT_ID);
    expect(await colt(services)).toBe("8000000");
    expect(await services.listOperations(DEMO_ACCOUNT_ID)).toHaveLength(0);
    expect(await services.resolveToken(token)).toMatchObject({ accountId: DEMO_ACCOUNT_ID });
  });

  it("ids that are not uuids are unknown, not database errors", async () => {
    await expect(services.getAccountOverview("no-existe")).rejects.toMatchObject({ code: "not_found" });
    expect(await services.getOperation(DEMO_ACCOUNT_ID, "abc")).toBeNull();
    await expect(services.approveOperation(DEMO_ACCOUNT_ID, "abc")).rejects.toMatchObject({ code: "not_found" });
    await expect(services.revokeAgentConnection(DEMO_ACCOUNT_ID, "abc")).rejects.toMatchObject({ code: "not_found" });
  });
});

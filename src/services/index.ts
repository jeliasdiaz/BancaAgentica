import "server-only";
import { beloPrices } from "@/adapters/prices/belo-public";
import { getDb } from "@/db/client";
import type { Services } from "./contracts";
import { createDbServices } from "./db";
import { getFakeServices } from "./fake";

// Entry point for server code (server actions, route handlers, the MCP route).
// Client components import types from "@/services/contracts", never from here.

export * from "./contracts";
export { DEMO_ACCOUNT_ID } from "./common";

const globalForDb = globalThis as unknown as { bancaDbServices?: Services };

/**
 * SERVICES=fake (default): in memory, one copy per server instance.
 * SERVICES=db: Postgres (DATABASE_URL), the same account on every Vercel instance.
 */
export function getServices(): Services {
  const mode = process.env.SERVICES ?? "fake";
  if (mode === "fake") return getFakeServices();
  if (mode === "db") {
    globalForDb.bancaDbServices ??= createDbServices({ db: getDb(), prices: beloPrices });
    return globalForDb.bancaDbServices;
  }
  throw new Error(`SERVICES=${mode} no existe: usa "fake" o "db".`);
}

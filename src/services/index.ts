import "server-only";
import type { Services } from "./contracts";
import { getFakeServices } from "./fake";

// Entry point for server code (server actions, route handlers, the MCP route).
// Client components import types from "@/services/contracts", never from here.

export * from "./contracts";
export { DEMO_ACCOUNT_ID } from "./fake";

/** SERVICES=fake (default): in memory. SERVICES=db: Postgres (issue #9, not built yet). */
export function getServices(): Services {
  const mode = process.env.SERVICES ?? "fake";
  if (mode === "fake") return getFakeServices();
  throw new Error(`SERVICES=${mode} todavía no existe: la implementación con base de datos es el issue #9.`);
}

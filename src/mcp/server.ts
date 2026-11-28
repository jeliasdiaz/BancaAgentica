import { timingSafeEqual } from "node:crypto";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { DEMO_ACCOUNT_ID } from "@/services/fake";
import type { Services } from "@/services/contracts";
import { registerTools, type Caller } from "./tools";

// The mandates MCP server: Authorization: Bearer <token> → account → tools (docs/arquitectura.md §7).

export const SERVER_INSTRUCTIONS = [
  "Eres un agente que opera una cuenta de Belo con un mandato firmado por la persona.",
  "1. Llama get_mandate antes de proponer: ahí está lo que tienes permitido.",
  "2. Toda propuesta lleva un motivo (reason) en palabras de la persona.",
  "3. Nunca digas que algo se hizo si su status no es 'executed'.",
  "4. Si queda 'pending_approval', dile a la persona que lo apruebe en la app; luego consulta get_operation.",
  "5. Si queda 'blocked', explica el motivo y el siguiente paso (nextStep); no intentes rodear la regla.",
].join("\n");

const MIN_DEMO_TOKEN_LENGTH = 24;

/**
 * MCP_DEMO_TOKEN: a fixed token for the demo account, to connect an agent before /conectar
 * exists (issue #27). Only in fake mode, where the account holds fictitious data.
 */
function isDemoToken(token: string): boolean {
  const demo = process.env.MCP_DEMO_TOKEN;
  if (!demo || demo.length < MIN_DEMO_TOKEN_LENGTH || (process.env.SERVICES ?? "fake") !== "fake") return false;
  const a = Buffer.from(token);
  const b = Buffer.from(demo);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function verifyToken(services: Services, token?: string): Promise<AuthInfo | undefined> {
  if (!token) return undefined;
  if (isDemoToken(token)) {
    return { token, clientId: "demo-token", scopes: [], extra: { accountId: DEMO_ACCOUNT_ID, connectionId: null } };
  }
  const resolved = await services.resolveToken(token);
  if (!resolved) return undefined;
  return {
    token,
    clientId: resolved.connectionId,
    scopes: [],
    extra: { accountId: resolved.accountId, connectionId: resolved.connectionId },
  };
}

function callerOf(extra: Record<string, unknown> | undefined): Caller {
  const accountId = extra?.accountId;
  const connectionId = extra?.connectionId;
  if (typeof accountId !== "string") throw new Error("La petición llegó sin un token verificado.");
  return { accountId, connectionId: typeof connectionId === "string" ? connectionId : null };
}

type WebHandler = (req: Request) => Response | Promise<Response>;

/**
 * Claude.ai custom connectors cannot send our Authorization header (custom header names need
 * Anthropic's approval and Authorization is reserved for OAuth). So the token can also travel in
 * the path, /api/mcp/<token>: it becomes the bearer token and the same verification runs.
 */
export function withPathToken(handler: WebHandler) {
  return (req: Request, token: string) => {
    const headers = new Headers(req.headers);
    headers.set("authorization", `Bearer ${token}`);
    // Rebuild from parts instead of `new Request(req, ...)`: inside Next the incoming request is not
    // the global Request class, and passing it as the first argument fails with "Invalid URL" (500).
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    return handler(
      new Request(req.url, {
        method: req.method,
        headers,
        body: hasBody ? req.body : undefined,
        ...(hasBody ? { duplex: "half" } : {}),
      } as RequestInit),
    );
  };
}

export function createMandateMcpHandler(services: Services) {
  const handler = createMcpHandler((server) => registerTools(server, services, callerOf), {
    serverInfo: { name: "belo-mandatos", version: "0.1.0" },
    instructions: SERVER_INSTRUCTIONS,
  });
  return withMcpAuth(handler, (_req, token) => verifyToken(services, token), { required: true });
}

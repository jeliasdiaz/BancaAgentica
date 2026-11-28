import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createRateLimiter, type RateLimiter } from "@/mcp/rate-limit";
import { ServiceError, type Services } from "@/services/contracts";
import {
  normalizeKey,
  ownerKey as ownerKeyFromEnv,
  resolveAccount,
  sameSecret,
  SESSION_COOKIE,
  sessionCookie,
  sessionSecret,
  signOwnerSession,
  signSession,
} from "./session";

// The demo sandbox and the agent tokens (issue #27, docs/arquitectura.md §7 and §8):
//   POST /api/demo              new seeded account + signed cookie (each juror gets their own)
//   GET  /api/demo              which account this browser sees
//   POST /api/demo/reset        reset this browser's account (the shared one: owner or CRON_SECRET)
//   POST /api/demo/owner        OWNER_KEY in the body -> cookie of the shared account's owner
//   DELETE /api/demo/owner      forget this browser's cookie
//   GET  /api/connections       connected agents of this account
//   POST /api/connections       new token, shown once, with the MCP URL to paste in Claude.ai
//   DELETE /api/connections/:id revoke an agent
// The account always comes from the cookie, never from the request body. On the shared account,
// whoever is not its owner can only look.

const createDemoSchema = z.object({ template: z.enum(["freelancer", "escudo", "boveda"]).optional() }).strict();
const ownerSchema = z.object({ key: z.string().min(1).max(400) }).strict();
const createConnectionSchema = z.object({ label: z.string().trim().min(1).max(60).optional() }).strict();

/** Up to 5 sandboxes or tokens per minute per visitor: enough for a person, not for a script. */
let sharedLimiter: RateLimiter | undefined;
function defaultLimiter(): RateLimiter {
  sharedLimiter ??= createRateLimiter({ limit: 5 });
  return sharedLimiter;
}

function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** An empty body counts as {}; anything that is not JSON is undefined (and fails validation). */
async function readJson(req: NextRequest): Promise<unknown> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

function invalid(message: string) {
  return json({ error: "invalid_input", message }, 400);
}

function rateLimited(retryAfterSeconds: number) {
  return json(
    { error: "rate_limited", message: `Demasiados intentos seguidos. Espera ${retryAfterSeconds} s.`, retryAfterSeconds },
    429,
    { "retry-after": String(retryAfterSeconds) },
  );
}

function readOnly() {
  return json(
    { error: "read_only", message: "En la cuenta compartida solo decide su dueño. Crea tu propia cuenta de demo para probar." },
    403,
  );
}

function bearerMatches(req: NextRequest, expected: string | undefined): boolean {
  if (!expected) return false;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createDemoApi(
  services: Services,
  {
    secret = () => sessionSecret(),
    limiter = defaultLimiter(),
    adminToken = () => process.env.CRON_SECRET,
    ownerKey = () => ownerKeyFromEnv(),
  }: {
    secret?: () => string;
    limiter?: RateLimiter;
    adminToken?: () => string | undefined;
    ownerKey?: () => string | null;
  } = {},
) {
  const account = (req: NextRequest) =>
    resolveAccount(services, req.cookies.get(SESSION_COOKIE)?.value, secret(), ownerKey());

  return {
    async createDemo(req: NextRequest) {
      const decision = limiter.take(`demo:${clientIp(req)}`);
      if (!decision.ok) return rateLimited(decision.retryAfterSeconds);
      const parsed = createDemoSchema.safeParse(await readJson(req));
      if (!parsed.success) return invalid('El cuerpo es opcional: { "template": "freelancer" | "escudo" | "boveda" }.');
      const template = parsed.data.template ?? "freelancer";
      const { accountId } = await services.createDemoAccount({ template });
      const res = json({ accountId, template, shared: false, canDecide: true }, 201);
      res.cookies.set(sessionCookie(signSession(accountId, secret())));
      return res;
    },

    async currentDemo(req: NextRequest) {
      return json(await account(req));
    },

    async enterAsOwner(req: NextRequest) {
      const decision = limiter.take(`owner:${clientIp(req)}`);
      if (!decision.ok) return rateLimited(decision.retryAfterSeconds);
      const key = ownerKey();
      if (!key) return json({ error: "not_configured", message: "Falta OWNER_KEY en el servidor." }, 503);
      const parsed = ownerSchema.safeParse(await readJson(req));
      const given = parsed.success ? normalizeKey(parsed.data.key) : "";
      if (!sameSecret(given, key)) {
        // The length of a random key is no secret, and it tells a cut paste from a key of another run.
        const why =
          given.length === key.length
            ? "Tiene el largo correcto pero no coincide: es de otra generación, o cambiaste OWNER_KEY en Vercel y falta Redeploy."
            : `La del servidor tiene ${key.length} caracteres y la que pegaste tiene ${given.length}.`;
        return json({ error: "wrong_key", message: `Esa llave no es. ${why}` }, 403);
      }
      const res = json({ owner: true });
      res.cookies.set(sessionCookie(signOwnerSession(key, secret())));
      return res;
    },

    async leave() {
      const res = json({ owner: false });
      res.cookies.set({ ...sessionCookie(""), maxAge: 0 });
      return res;
    },

    async resetDemo(req: NextRequest) {
      const { accountId, shared, canDecide } = await account(req);
      // The shared account is the live demo's: only its owner, or the operator with CRON_SECRET, resets it.
      if (!canDecide && !bearerMatches(req, adminToken())) {
        return json(
          { error: "shared_account", message: "La cuenta compartida no se reinicia desde aquí. Crea tu propia cuenta de demo." },
          403,
        );
      }
      await services.resetDemoAccount(accountId);
      return json({ accountId, shared, reset: true });
    },

    async listConnections(req: NextRequest) {
      const { accountId, shared } = await account(req);
      return json({ accountId, shared, connections: await services.listAgentConnections(accountId) });
    },

    async createConnection(req: NextRequest) {
      const { accountId, shared, canDecide } = await account(req);
      if (!canDecide) return readOnly();
      const decision = limiter.take(`connection:${accountId}:${clientIp(req)}`);
      if (!decision.ok) return rateLimited(decision.retryAfterSeconds);
      const parsed = createConnectionSchema.safeParse(await readJson(req));
      if (!parsed.success) return invalid('El cuerpo es opcional: { "label": "Claude de Ana" } (hasta 60 caracteres).');
      const { connection, token } = await services.createAgentConnection(accountId, parsed.data.label ?? "Mi agente");
      const origin = new URL(req.url).origin;
      return json(
        {
          accountId,
          shared,
          connection,
          // Shown only now: the service keeps just its hash.
          token,
          mcpUrl: `${origin}/api/mcp/${token}`,
          claudeCode: `claude mcp add --transport http belo-mandatos ${origin}/api/mcp --header "Authorization: Bearer ${token}"`,
        },
        201,
      );
    },

    async revokeConnection(req: NextRequest, connectionId: string) {
      const { accountId, canDecide } = await account(req);
      if (!canDecide) return readOnly();
      try {
        await services.revokeAgentConnection(accountId, connectionId);
      } catch (error) {
        if (error instanceof ServiceError && error.code === "not_found") {
          return json({ error: "not_found", message: "Ese agente no está conectado a esta cuenta." }, 404);
        }
        throw error;
      }
      return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
    },
  };
}

import { createHmac, timingSafeEqual } from "node:crypto";
import { ServiceError, type Services } from "@/services/contracts";
import { DEMO_ACCOUNT_ID } from "@/services/fake";

// Demo session (docs/arquitectura.md §8): a cookie signed with SESSION_SECRET that carries the
// account id. No passwords: every account holds fictitious data. Pure functions, so they can be
// tested without Next; src/server/current-account.ts reads the cookie in pages and server actions.

export const SESSION_COOKIE = "bm_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const MIN_SECRET_LENGTH = 16;
const DEV_SECRET = "dev-only-session-secret-never-in-production";

type Env = Record<string, string | undefined>;

/** SESSION_SECRET; outside production a fixed development secret is used when it is missing. */
export function sessionSecret(env: Env = process.env): string {
  const secret = env.SESSION_SECRET;
  if (secret && secret.length >= MIN_SECRET_LENGTH) return secret;
  if (env.NODE_ENV === "production") {
    throw new Error(`SESSION_SECRET falta o tiene menos de ${MIN_SECRET_LENGTH} caracteres.`);
  }
  return DEV_SECRET;
}

function mac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** "<payload>.<signature>", both base64url. The payload is { a: accountId, iat: seconds }. */
export function signSession(accountId: string, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ a: accountId, iat: Math.floor(now / 1000) })).toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

/** The account id of a valid, unexpired cookie; null for anything else. */
export function readSession(value: string | undefined, secret: string, now = Date.now()): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, signature] = parts;
  const expected = Buffer.from(mac(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data !== "object" || data === null) return null;
    const { a, iat } = data as { a?: unknown; iat?: unknown };
    if (typeof a !== "string" || !a || typeof iat !== "number") return null;
    const age = now / 1000 - iat;
    if (age < -60 || age > SESSION_MAX_AGE_SECONDS) return null;
    return a;
  } catch {
    return null;
  }
}

/** Cookie attributes: httpOnly, SameSite=Lax (no cross-site POST carries it), Secure in production. */
export function sessionCookie(value: string, env: Env = process.env) {
  return {
    name: SESSION_COOKIE,
    value,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export type ResolvedAccount = { accountId: string; shared: boolean };

/**
 * The session's own account when the cookie is valid and the account still exists; otherwise the
 * shared demo account. In fake mode each Vercel instance keeps its own accounts, so a sandbox can
 * vanish on a cold start: then the visitor lands on the shared account instead of an error.
 */
export async function resolveAccount(
  services: Services,
  cookieValue: string | undefined,
  secret: string,
): Promise<ResolvedAccount> {
  const fromCookie = readSession(cookieValue, secret);
  if (fromCookie && fromCookie !== DEMO_ACCOUNT_ID) {
    try {
      await services.getAccountOverview(fromCookie);
      return { accountId: fromCookie, shared: false };
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
    }
  }
  return { accountId: DEMO_ACCOUNT_ID, shared: true };
}

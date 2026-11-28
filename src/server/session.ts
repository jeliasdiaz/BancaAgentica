import { createHmac, timingSafeEqual } from "node:crypto";
import { ServiceError, type Services } from "@/services/contracts";
import { DEMO_ACCOUNT_ID } from "@/services/fake";

// Demo session (docs/arquitectura.md §8): a cookie signed with SESSION_SECRET that carries the
// account id. No passwords: every account holds fictitious data. Pure functions, so they can be
// tested without Next; src/server/current-account.ts reads the cookie in pages and server actions.
//
// The shared demo account is the live demo's: anyone can look at it, only its owner decides on it
// (approve, reject, unfreeze, agent tokens, reset). The owner proves it once with OWNER_KEY and gets
// a cookie bound to that key. Without OWNER_KEY nobody decides there: it fails closed.

export const SESSION_COOKIE = "bm_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const MIN_SECRET_LENGTH = 16;
const MIN_OWNER_KEY_LENGTH = 24;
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

/**
 * The key inside what people really paste, in Vercel or in the form: with spaces or quotes around,
 * with the "OWNER_KEY:" label, or the whole /entrar#key link.
 */
export function normalizeKey(value: string): string {
  const text = value.trim();
  return text
    .slice(text.lastIndexOf("#") + 1)
    .trim()
    .replace(/^OWNER_KEY\s*[:=]\s*/i, "")
    .replace(/^(["'`])(.*)\1$/, "$2")
    .trim();
}

/** OWNER_KEY (24 characters or more); null when missing or short, and then nobody is the owner. */
export function ownerKey(env: Env = process.env): string | null {
  const key = normalizeKey(env.OWNER_KEY ?? "");
  return key.length >= MIN_OWNER_KEY_LENGTH ? key : null;
}

function mac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Constant-time comparison of two strings of any length. */
export function sameSecret(a: string, b: string): boolean {
  const digest = (value: string) => createHmac("sha256", "compare").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** What an owner cookie carries: it proves OWNER_KEY without containing it, and dies if the key changes. */
function ownerMark(key: string, secret: string): string {
  return mac(`owner:${key}`, secret);
}

function sign(claims: Record<string, unknown>, secret: string): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

/** "<payload>.<signature>", both base64url. The payload is { a: accountId, iat: seconds }. */
export function signSession(accountId: string, secret: string, now = Date.now()): string {
  return sign({ a: accountId, iat: Math.floor(now / 1000) }, secret);
}

/** The cookie of the shared account's owner: same format, plus the mark of the current OWNER_KEY. */
export function signOwnerSession(key: string, secret: string, now = Date.now()): string {
  return sign({ a: DEMO_ACCOUNT_ID, iat: Math.floor(now / 1000), o: ownerMark(key, secret) }, secret);
}

/** The account id of a valid, unexpired cookie; null for anything else. */
export function readSession(value: string | undefined, secret: string, now = Date.now()): string | null {
  return readClaims(value, secret, now)?.accountId ?? null;
}

function readClaims(
  value: string | undefined,
  secret: string,
  now: number,
): { accountId: string; owner: string | null } | null {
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
    const { a, iat, o } = data as { a?: unknown; iat?: unknown; o?: unknown };
    if (typeof a !== "string" || !a || typeof iat !== "number") return null;
    const age = now / 1000 - iat;
    if (age < -60 || age > SESSION_MAX_AGE_SECONDS) return null;
    return { accountId: a, owner: typeof o === "string" ? o : null };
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

/** canDecide: this browser may act as the person (approve, reject, unfreeze, tokens, reset). */
export type ResolvedAccount = { accountId: string; shared: boolean; canDecide: boolean };

/**
 * The session's own account when the cookie is valid and the account still exists; otherwise the
 * shared demo account. In fake mode each Vercel instance keeps its own accounts, so a sandbox can
 * vanish on a cold start: then the visitor lands on the shared account instead of an error.
 * On the shared account, only a cookie marked with the current OWNER_KEY can decide.
 */
export async function resolveAccount(
  services: Services,
  cookieValue: string | undefined,
  secret: string,
  key: string | null = ownerKey(),
): Promise<ResolvedAccount> {
  const claims = readClaims(cookieValue, secret, Date.now());
  if (claims && claims.accountId !== DEMO_ACCOUNT_ID) {
    try {
      await services.getAccountOverview(claims.accountId);
      return { accountId: claims.accountId, shared: false, canDecide: true };
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
    }
  }
  const isOwner = Boolean(
    key && claims?.accountId === DEMO_ACCOUNT_ID && claims.owner && sameSecret(claims.owner, ownerMark(key, secret)),
  );
  return { accountId: DEMO_ACCOUNT_ID, shared: true, canDecide: isOwner };
}

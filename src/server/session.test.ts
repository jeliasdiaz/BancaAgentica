import { describe, expect, it } from "vitest";
import { createFakeServices, DEMO_ACCOUNT_ID } from "@/services/fake";
import { readSession, resolveAccount, SESSION_MAX_AGE_SECONDS, sessionCookie, sessionSecret, signSession } from "./session";

const SECRET = "test-secret-0123456789abcdef";
const NOW = Date.UTC(2026, 10, 28, 15, 0, 0);

describe("demo session cookie", () => {
  it("round-trips the account id", () => {
    expect(readSession(signSession("acc-1", SECRET, NOW), SECRET, NOW)).toBe("acc-1");
  });

  it("rejects a tampered, foreign, malformed or expired cookie", () => {
    const value = signSession("acc-1", SECRET, NOW);
    const [payload, signature] = value.split(".");
    const forged = Buffer.from(JSON.stringify({ a: "acc-2", iat: NOW / 1000 })).toString("base64url");
    expect(readSession(`${forged}.${signature}`, SECRET, NOW)).toBeNull();
    expect(readSession(`${payload}.${signature.slice(0, -2)}xx`, SECRET, NOW)).toBeNull();
    expect(readSession(value, "another-secret-0123456789", NOW)).toBeNull();
    for (const bad of [undefined, "", "abc", "a.b.c", `${payload}.`, ".sig"]) {
      expect(readSession(bad, SECRET, NOW)).toBeNull();
    }
    expect(readSession(value, SECRET, NOW + (SESSION_MAX_AGE_SECONDS + 1) * 1000)).toBeNull();
  });

  it("needs SESSION_SECRET in production and falls back only in development", () => {
    expect(sessionSecret({ SESSION_SECRET: SECRET, NODE_ENV: "production" })).toBe(SECRET);
    expect(() => sessionSecret({ NODE_ENV: "production" })).toThrow(/SESSION_SECRET/);
    expect(() => sessionSecret({ SESSION_SECRET: "short", NODE_ENV: "production" })).toThrow(/SESSION_SECRET/);
    expect(sessionSecret({ NODE_ENV: "development" })).toMatch(/dev-only/);
  });

  it("is httpOnly and SameSite=Lax, and Secure only in production", () => {
    expect(sessionCookie("v", { NODE_ENV: "production" })).toMatchObject({ httpOnly: true, sameSite: "lax", secure: true, path: "/" });
    expect(sessionCookie("v", { NODE_ENV: "development" }).secure).toBe(false);
  });

  it("resolves to the session's account, or to the shared demo account when it is invalid or gone", async () => {
    const services = createFakeServices();
    const { accountId } = await services.createDemoAccount();
    expect(await resolveAccount(services, signSession(accountId, SECRET), SECRET)).toEqual({ accountId, shared: false });
    expect(await resolveAccount(services, undefined, SECRET)).toEqual({ accountId: DEMO_ACCOUNT_ID, shared: true });
    expect(await resolveAccount(services, signSession("vanished", SECRET), SECRET)).toEqual({
      accountId: DEMO_ACCOUNT_ID,
      shared: true,
    });
  });
});

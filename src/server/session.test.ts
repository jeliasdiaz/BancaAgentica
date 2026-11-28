import { describe, expect, it } from "vitest";
import { createFakeServices, DEMO_ACCOUNT_ID } from "@/services/fake";
import {
  normalizeKey,
  ownerKey,
  readSession,
  resolveAccount,
  SESSION_MAX_AGE_SECONDS,
  sessionCookie,
  sessionSecret,
  signOwnerSession,
  signSession,
} from "./session";

const SECRET = "test-secret-0123456789abcdef";
const NOW = Date.UTC(2026, 10, 28, 15, 0, 0);
const KEY = "owner-key-for-tests-0123456789";
const LOOK_ONLY = { accountId: DEMO_ACCOUNT_ID, shared: true, canDecide: false };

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
    expect(await resolveAccount(services, signSession(accountId, SECRET), SECRET, KEY)).toEqual({
      accountId,
      shared: false,
      canDecide: true,
    });
    expect(await resolveAccount(services, undefined, SECRET, KEY)).toEqual(LOOK_ONLY);
    expect(await resolveAccount(services, signSession("vanished", SECRET), SECRET, KEY)).toEqual(LOOK_ONLY);
  });

  it("only a cookie marked with the current OWNER_KEY decides on the shared account", async () => {
    const services = createFakeServices();
    const owner = signOwnerSession(KEY, SECRET);
    expect(await resolveAccount(services, owner, SECRET, KEY)).toEqual({ ...LOOK_ONLY, canDecide: true });
    // The cookie does not contain the key.
    expect(Buffer.from(owner.split(".")[0], "base64url").toString()).not.toContain(KEY);

    // A signed cookie for "demo" without the mark, one from a rotated key, one signed with another secret.
    expect(await resolveAccount(services, signSession(DEMO_ACCOUNT_ID, SECRET), SECRET, KEY)).toEqual(LOOK_ONLY);
    expect(await resolveAccount(services, owner, SECRET, "another-owner-key-0123456789")).toEqual(LOOK_ONLY);
    expect(await resolveAccount(services, signOwnerSession(KEY, "another-secret-0123456789"), SECRET, KEY)).toEqual(LOOK_ONLY);
    // An owner cookie past its age.
    const old = signOwnerSession(KEY, SECRET, Date.now() - (SESSION_MAX_AGE_SECONDS + 60) * 1000);
    expect(await resolveAccount(services, old, SECRET, KEY)).toEqual(LOOK_ONLY);
  });

  it("finds the key in what people paste: spaces, quotes, the label or the whole link", () => {
    const link = `https://banca-agentica.vercel.app/entrar#${KEY}`;
    for (const pasted of [`${KEY} `, `  ${KEY}\n`, `"${KEY}"`, `OWNER_KEY: ${KEY} `, `OWNER_KEY=${KEY}`, link, `OWNER_KEY: ${KEY} \nLink: ${link}`]) {
      expect(normalizeKey(pasted)).toBe(KEY);
      expect(ownerKey({ OWNER_KEY: pasted })).toBe(KEY);
    }
    expect(normalizeKey(`${KEY}x`)).not.toBe(KEY);
  });

  it("fails closed: without OWNER_KEY, or with a short one, nobody decides on the shared account", async () => {
    expect(ownerKey({})).toBeNull();
    expect(ownerKey({ OWNER_KEY: "short" })).toBeNull();
    expect(ownerKey({ OWNER_KEY: KEY })).toBe(KEY);
    expect(await resolveAccount(createFakeServices(), signOwnerSession(KEY, SECRET), SECRET, null)).toEqual(LOOK_ONLY);
  });
});

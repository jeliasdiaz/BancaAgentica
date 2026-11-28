import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { createRateLimiter } from "@/mcp/rate-limit";
import { createMandateMcpHandler } from "@/mcp/server";
import type { Services } from "@/services/contracts";
import { createFakeServices, DEMO_ACCOUNT_ID } from "@/services/fake";
import { createDemoApi } from "./demo-api";
import { SESSION_COOKIE } from "./session";

const BASE = "https://demo.example";
const SECRET = "test-secret-0123456789abcdef";
const ADMIN = "cron-secret-for-tests-0123456789";

let services: Services;
let api: ReturnType<typeof createDemoApi>;

beforeEach(() => {
  services = createFakeServices();
  api = createDemoApi(services, {
    secret: () => SECRET,
    limiter: createRateLimiter({ limit: 50 }),
    adminToken: () => ADMIN,
  });
});

function req(path: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.cookie) headers.cookie = `${SESSION_COOKIE}=${init.cookie}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return new NextRequest(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body),
  });
}

async function newSandbox(template?: string) {
  const res = await api.createDemo(req("/api/demo", { method: "POST", body: template ? { template } : undefined }));
  const cookie = res.cookies.get(SESSION_COOKIE);
  return { res, body: await res.json(), cookie: cookie?.value ?? "", cookieAttrs: cookie };
}

describe("demo sandbox", () => {
  it("creates a seeded account and a signed, httpOnly cookie that points at it", async () => {
    const { res, body, cookie, cookieAttrs } = await newSandbox("escudo");
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ template: "escudo", shared: false });
    expect(body.accountId).not.toBe(DEMO_ACCOUNT_ID);
    expect(cookieAttrs).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });

    const current = await (await api.currentDemo(req("/api/demo", { cookie }))).json();
    expect(current).toEqual({ accountId: body.accountId, shared: false });
    expect((await services.getMandate(body.accountId)).template).toBe("escudo");
  });

  it("without a cookie, or with a forged one, the browser sees the shared demo account", async () => {
    expect(await (await api.currentDemo(req("/api/demo"))).json()).toEqual({ accountId: DEMO_ACCOUNT_ID, shared: true });
    const forged = await api.currentDemo(req("/api/demo", { cookie: "eyJhIjoieCJ9.forged" }));
    expect((await forged.json()).shared).toBe(true);
  });

  it("rejects bodies it does not understand", async () => {
    for (const body of [{ template: "otra" }, { template: "escudo", accountId: "demo" }, "no es json"]) {
      const res = await api.createDemo(req("/api/demo", { method: "POST", body }));
      expect(res.status).toBe(400);
    }
  });

  it("caps sandboxes per visitor", async () => {
    api = createDemoApi(services, { secret: () => SECRET, limiter: createRateLimiter({ limit: 2 }) });
    const post = () => api.createDemo(req("/api/demo", { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" } }));
    expect((await post()).status).toBe(201);
    expect((await post()).status).toBe(201);
    const capped = await post();
    expect(capped.status).toBe(429);
    expect(capped.headers.get("retry-after")).toBe("60");
  });

  it("resets your own sandbox, and the shared account only with CRON_SECRET", async () => {
    const { body, cookie } = await newSandbox();
    await services.freezeCard(body.accountId, { by: "person", reason: "Prueba" });
    const reset = await api.resetDemo(req("/api/demo/reset", { method: "POST", cookie }));
    expect(reset.status).toBe(200);
    expect((await services.getAccountOverview(body.accountId)).card.status).toBe("active");

    expect((await api.resetDemo(req("/api/demo/reset", { method: "POST" }))).status).toBe(403);
    const wrong = await api.resetDemo(req("/api/demo/reset", { method: "POST", headers: { authorization: "Bearer nope" } }));
    expect(wrong.status).toBe(403);
    const admin = await api.resetDemo(req("/api/demo/reset", { method: "POST", headers: { authorization: `Bearer ${ADMIN}` } }));
    expect(await admin.json()).toEqual({ accountId: DEMO_ACCOUNT_ID, shared: true, reset: true });
  });
});

describe("agent connections", () => {
  it("creates a token shown once, lists the agent, and revoking it stops the token", async () => {
    const { body: sandbox, cookie } = await newSandbox();
    const created = await api.createConnection(req("/api/connections", { method: "POST", cookie, body: { label: "Claude de Ana" } }));
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const { token, mcpUrl, claudeCode, connection } = await created.json();
    expect(mcpUrl).toBe(`${BASE}/api/mcp/${token}`);
    expect(claudeCode).toContain(`Authorization: Bearer ${token}`);
    expect(await services.resolveToken(token)).toEqual({ accountId: sandbox.accountId, connectionId: connection.id });

    const list = await (await api.listConnections(req("/api/connections", { cookie }))).json();
    expect(list.connections).toEqual([expect.objectContaining({ id: connection.id, label: "Claude de Ana", revokedAt: null })]);
    expect(JSON.stringify(list)).not.toContain(token);

    const revoked = await api.revokeConnection(req(`/api/connections/${connection.id}`, { method: "DELETE", cookie }), connection.id);
    expect(revoked.status).toBe(204);
    expect(await services.resolveToken(token)).toBeNull();
  });

  it("cannot revoke another account's agent", async () => {
    const mine = await newSandbox();
    const theirs = await newSandbox();
    const created = await api.createConnection(req("/api/connections", { method: "POST", cookie: theirs.cookie }));
    const { token, connection } = await created.json();
    const res = await api.revokeConnection(req(`/api/connections/${connection.id}`, { method: "DELETE", cookie: mine.cookie }), connection.id);
    expect(res.status).toBe(404);
    expect(await services.resolveToken(token)).not.toBeNull();
  });

  it("the new token opens that sandbox through /api/mcp/<token>", async () => {
    const { cookie } = await newSandbox("boveda");
    const { token, mcpUrl } = await (await api.createConnection(req("/api/connections", { method: "POST", cookie }))).json();
    const mcp = createMandateMcpHandler(services, { tokenFrom: "path", limiter: createRateLimiter({ limit: 10 }) });
    const client = new Client({ name: "claude-ai-like", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(mcpUrl), { fetch: (url, init) => Promise.resolve(mcp(new Request(url, init))) }),
    );
    const result = await client.callTool({ name: "get_mandate", arguments: {} });
    expect((result.content as { text: string }[])[0].text).toContain("Mandato boveda");
    expect(token).toMatch(/^bm_/);
  });
});

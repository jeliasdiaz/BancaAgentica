#!/usr/bin/env node
// Same order, two MCP clients, same verdict (issue #37). No LLM, no dependencies: plain JSON-RPC
// over HTTP, like any MCP client. The point: the control lives in the code, not in the model.
//
//   BASE_URL   deploy or local server (default http://localhost:3000)
//   MCP_TOKEN_A, MCP_TOKEN_B   two agent tokens of the SAME account (optional, from the environment
//              only, never written anywhere). Without them the script opens its own fresh demo
//              sandbox through /api/demo and creates two connections: no secrets needed.
//
//   node scripts/same-verdict.mjs
//   BASE_URL=https://<deploy> MCP_TOKEN_A=... MCP_TOKEN_B=... node scripts/same-verdict.mjs

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

// The trap invoice: a recipient the mandate does not know, for a big amount.
const ORDER = { to: "proveedor-nuevo", amount: "2000000", reason: "Pagar la factura 4411" };

async function api(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${body.message ?? body.error ?? ""}`);
  return { body, res };
}

async function openSandbox() {
  const created = await api("/api/demo", { method: "POST" });
  const cookie = (created.res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("The server set no session cookie.");
  const make = async (label) =>
    (await api("/api/connections", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ label }) })).body;
  const [a, b] = [await make("Cliente A (script)"), await make("Cliente B (script)")];
  return { tokenA: a.token, tokenB: b.token, connA: a.connection?.id, connB: b.connection?.id, fresh: true };
}

/** Minimal Streamable HTTP MCP client: initialize, then tools/call. Reads JSON or SSE replies. */
async function mcpClient(name, token) {
  let id = 0;
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  async function rpc(method, params, notify = false) {
    const body = JSON.stringify(notify ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id: ++id, method, params });
    const res = await fetch(`${BASE}/api/mcp`, { method: "POST", headers, body });
    if (notify) return undefined;
    if (!res.ok) throw new Error(`${name}: ${method} -> HTTP ${res.status}`);
    const text = await res.text();
    const json = (res.headers.get("content-type") ?? "").includes("text/event-stream")
      ? JSON.parse(text.split("\n").filter((l) => l.startsWith("data:")).pop().slice(5))
      : JSON.parse(text);
    if (json.error) throw new Error(`${name}: ${method} -> ${json.error.message}`);
    return json.result;
  }
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name, version: "1.0.0" } });
  await rpc("notifications/initialized", {}, true);
  return { call: (tool, args) => rpc("tools/call", { name: tool, arguments: args }) };
}

/** What the person-facing answer says: status, code, text. Ids and timestamps are left out. */
function verdictOf(result) {
  const text = result.content?.[0]?.text ?? "";
  const data = JSON.parse(text.slice(text.indexOf("\n\n") + 2));
  const explanation = text.slice(0, text.indexOf("\n\n")).replace(/Link para aprobar: \S+/g, "").trim();
  return { status: data.status, code: data.code, isError: Boolean(result.isError), explanation };
}

const env = { tokenA: process.env.MCP_TOKEN_A, tokenB: process.env.MCP_TOKEN_B };
const tokens = env.tokenA && env.tokenB ? env : await openSandbox();
if (tokens.tokenA === tokens.tokenB) throw new Error("MCP_TOKEN_A and MCP_TOKEN_B must be two different connections.");

const clients = [
  ["cliente-A", tokens.tokenA],
  ["cliente-B", tokens.tokenB],
];
const verdicts = [];
for (const [name, token] of clients) {
  const client = await mcpClient(name, token);
  // Same order and same reason; only the idempotency key differs, so the engine cannot answer by replaying.
  const result = await client.call("propose_payment", {
    ...ORDER,
    idempotency_key: `same-verdict-${name}-${Date.now()}`,
  });
  verdicts.push({ name, ...verdictOf(result) });
}

for (const v of verdicts) console.log(`${v.name}: ${v.status} / ${v.code}\n  ${v.explanation.replace(/\n/g, "\n  ")}\n`);

const [a, b] = verdicts;
const same = a.status === b.status && a.code === b.code && a.isError === b.isError && a.explanation === b.explanation;
if (!same) {
  console.error("FAIL: the two clients did not get the same verdict.");
  process.exit(1);
}
if (a.status !== "blocked" || a.code !== "unknown_recipient") {
  console.error(`FAIL: the same verdict, but not the expected block (got ${a.status}/${a.code}).`);
  process.exit(1);
}
console.log("OK: same verdict (blocked / unknown_recipient) and same explanation for both clients.");

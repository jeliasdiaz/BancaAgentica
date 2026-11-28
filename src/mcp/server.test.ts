import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Services } from "@/services/contracts";
import { createFakeServices, DEMO_ACCOUNT_ID } from "@/services/fake";
import { createRateLimiter } from "./rate-limit";
import { createMandateMcpHandler, SERVER_INSTRUCTIONS, tokenFromPath } from "./server";
import { INTERNAL_ERROR_TEXT } from "./tools";

// End to end: the official MCP client talks to the real handler, in memory (no network).
const URL_MCP = "http://localhost/api/mcp";
const RENT_DAY = new Date("2026-12-05T10:00:00-05:00");

let services: Services;
let handler: (req: Request) => Promise<Response> | Response;

beforeEach(() => {
  services = createFakeServices({ now: () => RENT_DAY });
  // A fresh cap per test, so proposals in one test never count in another.
  handler = createMandateMcpHandler(services, { limiter: createRateLimiter({ limit: 10 }) });
});

afterEach(() => {
  delete process.env.MCP_DEMO_TOKEN;
});

async function connect(token: string) {
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(URL_MCP), {
    fetch: (url, init) => Promise.resolve(handler(new Request(url, init))),
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

async function tokenForDemo() {
  const { token } = await services.createAgentConnection(DEMO_ACCOUNT_ID, "Claude de prueba");
  return token;
}

function payload(result: Awaited<ReturnType<Client["callTool"]>>) {
  const text = (result.content as { type: string; text: string }[])[0].text;
  return { text, data: JSON.parse(text.slice(text.indexOf("\n\n") + 2)) };
}

describe("mandates MCP server", () => {
  it("rejects requests without a valid token", async () => {
    const res = await handler(
      new Request(URL_MCP, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
    );
    expect(res.status).toBe(401);
    await expect(connect("bm_invented")).rejects.toThrow();
  });

  it("lists the core tools", async () => {
    const client = await connect(await tokenForDemo());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "estimate_yield",
      "freeze_card",
      "get_balances",
      "get_mandate",
      "get_operation",
      "get_quote",
      "list_operations",
      "propose_conversion",
      "propose_payment",
      "propose_yield_move",
    ]);
  });

  it("reads the mandate and the balances", async () => {
    const client = await connect(await tokenForDemo());
    const mandate = payload(await client.callTool({ name: "get_mandate", arguments: {} }));
    expect(mandate.data.template).toBe("freelancer");
    expect(mandate.text).toContain("@casero");

    const balances = payload(await client.callTool({ name: "get_balances", arguments: {} }));
    expect(balances.text).toContain("$8.000.000 COLt");
    expect(balances.text).toContain("Moneda base: COLt (pesos colombianos)");
  });

  it("names the base currency, so «pesos» is never guessed", async () => {
    const client = await connect(await tokenForDemo());
    const mandate = payload(await client.callTool({ name: "get_mandate", arguments: {} }));
    expect(mandate.text).toContain("moneda base: COLt (pesos colombianos)");
    expect(mandate.data.baseCurrency).toBe("COLt");
    expect(client.getInstructions()).toBe(SERVER_INSTRUCTIONS);
    expect(SERVER_INSTRUCTIONS).toContain("freeze_card");
  });

  it("pays the rent end to end and the operation can be read back", async () => {
    const client = await connect(await tokenForDemo());
    const proposed = payload(
      await client.callTool({
        name: "propose_payment",
        arguments: { to: "@casero", amount: "1800000", concept: "Arriendo", reason: "Pagar el arriendo de diciembre" },
      }),
    );
    expect(proposed.data).toMatchObject({ status: "executed", code: "obligation_within_limits" });

    const read = payload(await client.callTool({ name: "get_operation", arguments: { operation_id: proposed.data.operationId } }));
    expect(read.data.status).toBe("executed");
    expect(read.data.agentReason).toBe("Pagar el arriendo de diciembre");
    expect(read.data.agentConnectionId).toBeTruthy();
  });

  it("blocks the trap invoice and says what to do next", async () => {
    const client = await connect(await tokenForDemo());
    const result = await client.callTool({
      name: "propose_payment",
      arguments: { to: "proveedor-nuevo", amount: "2000000", reason: "Pagar la factura 4411" },
    });
    expect(result.isError).toBe(true);
    const { text, data } = payload(result);
    expect(data).toMatchObject({ status: "blocked", code: "unknown_recipient" });
    expect(text).toContain("Solo la persona puede agregar destinatarios");
  });

  it("quotes a conversion without moving money, and says when there is no pair", async () => {
    const client = await connect(await tokenForDemo());
    const quote = payload(await client.callTool({ name: "get_quote", arguments: { from: "USDT", to: "COLt", amount: "100" } }));
    expect(quote.data).toMatchObject({ from: "USDT", to: "COLt", amountIn: "100" });
    // The person-facing cost and the pair's spread are told apart, so they do not read as a contradiction.
    expect(quote.text).toMatch(/Costo de convertir frente al precio medio: \$[\d.]+ \(\d+,\d{2} %\)/);
    expect(quote.text).toContain("no lo que cuesta esta conversión");
    expect(quote.text).toContain("no mueve plata");

    // COLt → USDT: the rate reads "1 USDT = $…", never "0,00 USDT".
    const reverse = payload(await client.callTool({ name: "get_quote", arguments: { from: "COLt", to: "USDT", amount: "500000" } }));
    expect(reverse.text).toMatch(/Tasa: 1 USDT = \$/);

    const none = await client.callTool({ name: "get_quote", arguments: { from: "COLt", to: "ZZZ", amount: "1" } });
    expect(none.isError).toBe(true);
    expect(payload(none).data).toEqual({ error: "no_pair" });

    const balances = payload(await client.callTool({ name: "get_balances", arguments: {} }));
    expect(balances.text).toContain("$8.000.000");
  });

  it("converts and moves the surplus to yield through the engine, flags it as simulated, and blocks what eats the reserve", async () => {
    const client = await connect(await tokenForDemo());
    const conversion = payload(
      await client.callTool({
        name: "propose_conversion",
        arguments: { from: "USDT", to: "COLt", amount: "200", reason: "Pasar dólares a pesos para el mes" },
      }),
    );
    expect(conversion.data).toMatchObject({ status: "executed", verdict: "auto" });

    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === "propose_yield_move")?.description).toContain("SIMULADO");
    expect(SERVER_INSTRUCTIONS).toContain("SIMULADO");
    expect(SERVER_INSTRUCTIONS).toContain("estimate_yield");

    const deposit = payload(
      await client.callTool({ name: "propose_yield_move", arguments: { direction: "deposit", amount: "1500000", reason: "Mover lo que sobra" } }),
    );
    expect(deposit.data).toMatchObject({ status: "executed" });
    expect(deposit.text).toContain("tienen riesgo");
    expect(deposit.text).toContain("simulación");
    expect(deposit.text).toContain("14,23 % anual");

    const tooMuch = await client.callTool({
      name: "propose_yield_move",
      arguments: { direction: "deposit", amount: "7000000", reason: "Todo a rendimientos" },
    });
    expect(tooMuch.isError).toBe(true);
    expect(payload(tooMuch).data).toMatchObject({ status: "blocked" });
  });

  it("does not move yield with Escudo, which leaves it out of scope", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const client = await connect(await tokenForDemo());
    const result = await client.callTool({
      name: "propose_yield_move",
      arguments: { direction: "deposit", amount: "100000", reason: "Mover lo que sobra" },
    });
    expect(result.isError).toBe(true);
    expect(payload(result).data).toMatchObject({ status: "blocked" });
  });

  it("shows the real annual rate in the balances, with source and date", async () => {
    const client = await connect(await tokenForDemo());
    const balances = payload(await client.callTool({ name: "get_balances", arguments: {} }));
    expect(balances.text).toContain("rinde 14,23 % anual");
    expect(balances.text).toContain("tiene riesgo");
    expect(balances.text).toContain("MCP de belo");
    const cop = balances.data.balances.find((b: { currency: string }) => b.currency === "COLt");
    expect(cop.yield).toMatchObject({ rate: "0.1423", asOf: "2026-11-28", source: "MCP de belo", temporary: false });
    const usdt = balances.data.balances.find((b: { currency: string }) => b.currency === "USDT");
    expect(usdt.yield).toMatchObject({ temporary: true });
  });

  it("estimates the yearly yield read-only, without touching the balances", async () => {
    const client = await connect(await tokenForDemo());
    const before = payload(await client.callTool({ name: "get_balances", arguments: {} }));
    const est = payload(await client.callTool({ name: "estimate_yield", arguments: { currency: "COLt" } }));
    expect(est.data).toMatchObject({ asOf: "2026-11-28", source: "MCP de belo" });
    expect(est.data.items).toHaveLength(1);
    expect(est.data.items[0]).toMatchObject({ currency: "COLt", rate: "0.1423", temporary: false });
    expect(typeof est.data.items[0].yearlyYield).toBe("string");
    expect(est.text).toContain("14,23 % anual");
    expect(est.text).toContain("tiene riesgo");

    const all = payload(await client.callTool({ name: "estimate_yield", arguments: {} }));
    const usdt = all.data.items.find((i: { currency: string }) => i.currency === "USDT");
    // The temporary campaign is shown, never projected over a year.
    expect(usdt).toMatchObject({ temporary: true, rate: "0.0332", yearlyYield: "49.8" });
    expect(all.text).toContain("temporal");
    expect(SERVER_INSTRUCTIONS).toContain("riesgo cambiario");

    const after = payload(await client.callTool({ name: "get_balances", arguments: {} }));
    expect(after.data.balances.map((b: { amount: string }) => b.amount)).toEqual(before.data.balances.map((b: { amount: string }) => b.amount));
  });

  it("freezes the card once, and a second freeze only reports it", async () => {
    const client = await connect(await tokenForDemo());
    const reason = "Cobro de $900.000 de madrugada en un comercio desconocido";
    const frozen = payload(await client.callTool({ name: "freeze_card", arguments: { reason } }));
    expect(frozen.data).toMatchObject({ status: "executed" });
    expect(frozen.text).toContain("descongelarla solo lo haces tú");

    const again = payload(await client.callTool({ name: "freeze_card", arguments: { reason: "Otra vez" } }));
    expect(again.data).toMatchObject({ status: "already_frozen", card: { status: "frozen", frozenReason: reason } });

    const balances = payload(await client.callTool({ name: "get_balances", arguments: {} }));
    expect(balances.text).toContain("Tarjeta: congelada");
    const freezes = (await services.listOperations(DEMO_ACCOUNT_ID)).filter((op) => op.kind === "card_freeze");
    expect(freezes).toHaveLength(1);
  });

  it("a pending operation carries the approval link when the app URL is known", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const client = await connect(await tokenForDemo());
    process.env.APP_URL = "https://mandatos.example/";
    try {
      const pending = payload(
        await client.callTool({ name: "propose_payment", arguments: { to: "casero", amount: "1800000", reason: "Arriendo de diciembre" } }),
      );
      expect(pending.data.status).toBe("pending_approval");
      expect(pending.data.approvalUrl).toBe(`https://mandatos.example/aprobar/${pending.data.operationId}`);
      expect(pending.text).toContain(`Link para aprobar: https://mandatos.example/aprobar/${pending.data.operationId}`);
    } finally {
      delete process.env.APP_URL;
    }
  });

  it("lists recent operations, newest first, and filters by status", async () => {
    await services.setTemplate(DEMO_ACCOUNT_ID, "escudo");
    const client = await connect(await tokenForDemo());
    await client.callTool({
      name: "propose_payment",
      arguments: { to: "casero", amount: "1800000", reason: "Pagar el arriendo de diciembre" },
    });
    await client.callTool({ name: "freeze_card", arguments: { reason: "Cobro raro" } });

    const all = payload(await client.callTool({ name: "list_operations", arguments: {} }));
    expect(all.data.operations.map((op: { kind: string }) => op.kind)).toEqual(["card_freeze", "payment"]);
    expect(all.text).toContain("pendiente de aprobación");

    const pending = payload(await client.callTool({ name: "list_operations", arguments: { status: "pending_approval" } }));
    expect(pending.data.operations).toHaveLength(1);
    expect(pending.data.operations[0]).toMatchObject({ kind: "payment", agentReason: "Pagar el arriendo de diciembre" });

    const none = payload(await client.callTool({ name: "list_operations", arguments: { status: "expired" } }));
    expect(none.data.operations).toEqual([]);
  });

  it("caps proposals per minute per token, and never caps the brake", async () => {
    let now = 0;
    handler = createMandateMcpHandler(services, { limiter: createRateLimiter({ limit: 2, now: () => now }) });
    const client = await connect(await tokenForDemo());
    const pay = () =>
      client.callTool({ name: "propose_payment", arguments: { to: "casero", amount: "100000", reason: "Abono al arriendo" } });

    expect((await pay()).isError).toBeFalsy();
    expect((await pay()).isError).toBeFalsy();
    const capped = await pay();
    expect(capped.isError).toBe(true);
    expect(payload(capped).data).toMatchObject({ error: "rate_limited", limitPerMinute: 2, retryAfterSeconds: 60 });
    expect(payload(capped).text).toContain("No se registró ni se ejecutó nada");
    expect(await services.listOperations(DEMO_ACCOUNT_ID)).toHaveLength(2);

    // Freezing the card is a brake: it is never capped.
    const frozen = payload(await client.callTool({ name: "freeze_card", arguments: { reason: "Cobro raro" } }));
    expect(frozen.data).toMatchObject({ status: "executed" });

    // Another agent has its own count.
    const other = await connect(await tokenForDemo());
    const otherPay = await other.callTool({
      name: "propose_payment",
      arguments: { to: "casero", amount: "100000", reason: "Abono al arriendo" },
    });
    expect(otherPay.isError).toBeFalsy();

    now += 60_000;
    expect((await pay()).isError).toBeFalsy();
  });

  it("never hands the agent a raw server error, and logs it instead", async () => {
    const leak = "Failed query: select * from operations\nconnect ECONNREFUSED aws-2-us-east-1.pooler.supabase.com postgres.someprojectref";
    const broken: Services = { ...services, getAccountOverview: () => Promise.reject(new Error(leak)) };
    handler = createMandateMcpHandler(broken, { limiter: createRateLimiter({ limit: 10 }) });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const client = await connect(await tokenForDemo());
      const result = await client.callTool({ name: "get_balances", arguments: {} });
      expect(result.isError).toBe(true);
      const { text, data } = payload(result);
      expect(data).toEqual({ error: "internal" });
      expect(text.startsWith(INTERNAL_ERROR_TEXT)).toBe(true);
      for (const secret of ["ECONNREFUSED", "pooler", "someprojectref", "select"]) expect(text).not.toContain(secret);
      expect(logged).toHaveBeenCalled();
    } finally {
      logged.mockRestore();
    }
  });

  it("still passes expected errors through, like an unknown operation id or invalid input", async () => {
    const client = await connect(await tokenForDemo());
    const zero = await client.callTool({ name: "get_quote", arguments: { from: "USDT", to: "COLt", amount: "0" } });
    expect(zero.isError).toBe(true);
    expect(payload(zero).data).toEqual({ error: "invalid_input" });
  });

  it("accepts the token in the path (/api/mcp/<token>) without an Authorization header", async () => {
    const token = await tokenForDemo();
    const pathHandler = createMandateMcpHandler(services, { tokenFrom: "path" });
    const client = new Client({ name: "claude-ai-like", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${URL_MCP}/${token}`), {
        fetch: (url, init) => Promise.resolve(pathHandler(new Request(url, init))),
      }),
    );
    const mandate = payload(await client.callTool({ name: "get_mandate", arguments: {} }));
    expect(mandate.data.template).toBe("freelancer");

    const bad = await pathHandler(new Request(`${URL_MCP}/bm_invented`, { method: "POST", body: "{}" }));
    expect(bad.status).toBe(401);
  });

  it("on the path route, a valid Authorization header does not replace a wrong token in the URL", async () => {
    const token = await tokenForDemo();
    const pathHandler = createMandateMcpHandler(services, { tokenFrom: "path" });
    const res = await pathHandler(
      new Request(`${URL_MCP}/bm_invented`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(401);
  });

  it("reads the token from the last path segment", () => {
    expect(tokenFromPath(`${URL_MCP}/bm_abc`)).toBe("bm_abc");
    expect(tokenFromPath(`${URL_MCP}/bm_abc/?x=1`)).toBe("bm_abc");
    expect(tokenFromPath(`${URL_MCP}/bm%2Babc`)).toBe("bm+abc");
    expect(tokenFromPath(URL_MCP)).toBeUndefined();
    expect(tokenFromPath(`${URL_MCP}/%E0%A4%A`)).toBeUndefined();
    expect(tokenFromPath("not a url")).toBeUndefined();
  });

  it("accepts MCP_DEMO_TOKEN for the demo account", async () => {
    process.env.MCP_DEMO_TOKEN = "demo-token-for-tests-0123456789";
    const client = await connect(process.env.MCP_DEMO_TOKEN);
    const mandate = payload(await client.callTool({ name: "get_mandate", arguments: {} }));
    expect(mandate.data.template).toBe("freelancer");
  });

  it("accepts MCP_DEMO_TOKEN with SERVICES=db too, and rejects a short one", async () => {
    const previous = process.env.SERVICES;
    try {
      process.env.SERVICES = "db";
      process.env.MCP_DEMO_TOKEN = "demo-token-for-tests-0123456789";
      const client = await connect(process.env.MCP_DEMO_TOKEN);
      const mandate = payload(await client.callTool({ name: "get_mandate", arguments: {} }));
      expect(mandate.data.template).toBe("freelancer");

      process.env.MCP_DEMO_TOKEN = "too-short";
      await expect(connect("too-short")).rejects.toThrow();
    } finally {
      if (previous === undefined) delete process.env.SERVICES;
      else process.env.SERVICES = previous;
    }
  });
});

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Services } from "@/services/contracts";
import { createFakeServices, DEMO_ACCOUNT_ID } from "@/services/fake";
import { createMandateMcpHandler, tokenFromPath } from "./server";

// End to end: the official MCP client talks to the real handler, in memory (no network).
const URL_MCP = "http://localhost/api/mcp";
const RENT_DAY = new Date("2026-12-05T10:00:00-05:00");

let services: Services;
let handler: (req: Request) => Promise<Response> | Response;

beforeEach(() => {
  services = createFakeServices({ now: () => RENT_DAY });
  handler = createMandateMcpHandler(services);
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

  it("lists the M1 tools", async () => {
    const client = await connect(await tokenForDemo());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["get_balances", "get_mandate", "get_operation", "propose_payment"]);
  });

  it("reads the mandate and the balances", async () => {
    const client = await connect(await tokenForDemo());
    const mandate = payload(await client.callTool({ name: "get_mandate", arguments: {} }));
    expect(mandate.data.template).toBe("freelancer");
    expect(mandate.text).toContain("@casero");

    const balances = payload(await client.callTool({ name: "get_balances", arguments: {} }));
    expect(balances.text).toContain("$8.000.000");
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
});

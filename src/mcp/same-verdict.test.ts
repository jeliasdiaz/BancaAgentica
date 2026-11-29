import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { createFakeServices, DEMO_ACCOUNT_ID } from "@/services/fake";
import { createRateLimiter } from "./rate-limit";
import { createMandateMcpHandler } from "./server";

// Issue #37: two different MCP clients (two connections of the same account) get the same verdict
// for the same order. The control lives in the engine, not in the model. No network, no LLM.
const NOW = new Date("2026-12-05T10:00:00-05:00");

describe("same verdict for two clients", () => {
  it("blocks the trap invoice identically, with the same explanation", async () => {
    const services = createFakeServices({ now: () => NOW });
    const handler = createMandateMcpHandler(services, { limiter: createRateLimiter({ limit: 10 }) });

    async function ask(clientName: string, key: string) {
      const { token } = await services.createAgentConnection(DEMO_ACCOUNT_ID, clientName);
      const client = new Client({ name: clientName, version: "1.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
          fetch: (url, init) => Promise.resolve(handler(new Request(url, init))),
          requestInit: { headers: { Authorization: `Bearer ${token}` } },
        }),
      );
      const result = await client.callTool({
        name: "propose_payment",
        arguments: { to: "proveedor-nuevo", amount: "2000000", reason: "Pagar la factura 4411", idempotency_key: key },
      });
      const text = (result.content as { text: string }[])[0].text;
      const data = JSON.parse(text.slice(text.indexOf("\n\n") + 2));
      return { isError: result.isError, explanation: text.slice(0, text.indexOf("\n\n")), status: data.status, code: data.code };
    }

    const a = await ask("cliente-A", "same-verdict-a");
    const b = await ask("cliente-B", "same-verdict-b");
    expect(a).toMatchObject({ status: "blocked", code: "unknown_recipient", isError: true });
    expect(b).toEqual(a);
  });
});

import { describe, expect, it, vi } from "vitest";
import { createBeloPriceSource } from "@/adapters/prices/belo-public";
import type { Quote } from "@/domain/quote";
import { createFakeServices, DEMO_ACCOUNT_ID } from "./fake";

// The quote provider is injected: no test here touches the network.

const liveQuote = (): Quote => ({
  pair: "USDT/COLt",
  from: "USDT",
  to: "COLt",
  side: "sell",
  amountIn: "10",
  amountOut: "40000",
  rate: "4000",
  midRate: "4000",
  bid: "4000",
  ask: "4000",
  mid: "4000",
  spread: "0",
  cost: "0",
  source: "live",
  fetchedAt: "2026-11-28T12:00:00.000Z",
});

describe("getQuote with an injected provider", () => {
  it("uses the injected (live) provider", async () => {
    const quotes = vi.fn(async () => liveQuote());
    const services = createFakeServices({ quotes });
    const quote = await services.getQuote(DEMO_ACCOUNT_ID, "USDT", "COLt", "10");
    expect(quotes).toHaveBeenCalledWith("USDT", "COLt", "10");
    expect(quote?.source).toBe("live");
  });

  it("falls back to the snapshot if the provider throws", async () => {
    const services = createFakeServices({
      quotes: async () => {
        throw new Error("boom");
      },
    });
    const quote = await services.getQuote(DEMO_ACCOUNT_ID, "USDT", "COLt", "10");
    expect(quote?.source).toBe("snapshot");
  });

  it("defaults to the deterministic snapshot", async () => {
    const services = createFakeServices();
    const a = await services.getQuote(DEMO_ACCOUNT_ID, "USDT", "COLt", "10");
    const b = await services.getQuote(DEMO_ACCOUNT_ID, "USDT", "COLt", "10");
    expect(a?.source).toBe("snapshot");
    expect(a).toEqual(b);
  });

  it("works with the Belo adapter on a failing fetch (snapshot source)", async () => {
    const prices = createBeloPriceSource({ fetch: async () => new Response("x", { status: 500 }) });
    const services = createFakeServices({ quotes: (f, t, a) => prices.getQuote(f, t, a) });
    const quote = await services.getQuote(DEMO_ACCOUNT_ID, "USDT", "COLt", "10");
    expect(quote?.source).toBe("snapshot");
  });

  it("works with the Belo adapter on a good fetch (live source)", async () => {
    const body = [{ pairCode: "USDT/COLt", bid: "4000", ask: "4100" }];
    const prices = createBeloPriceSource({ fetch: async () => Response.json(body) });
    const services = createFakeServices({ quotes: (f, t, a) => prices.getQuote(f, t, a) });
    const quote = await services.getQuote(DEMO_ACCOUNT_ID, "USDT", "COLt", "10");
    expect(quote?.source).toBe("live");
    expect(quote?.amountOut).toBe("40000");
  });
});

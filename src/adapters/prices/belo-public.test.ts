import { describe, expect, it, vi } from "vitest";
import { createBeloPriceSource, PRICE_CACHE_MS, RETRY_AFTER_FAILURE_MS, snapshotPrices } from "./belo-public";

const PAIRS = [
  { pairCode: "USDT/COLt", bid: "3400", ask: "3500", spread: "2.857" },
  { pairCode: "USDT/COLt", bid: "1", ask: "1", spread: "0" },
];

function okFetch(body: unknown = PAIRS) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
}

function clock(start = Date.parse("2026-11-28T12:00:00Z")) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

const asFetch = (f: unknown) => f as typeof fetch;

describe("belo public prices adapter", () => {
  it("returns a live quote with mid and spread as a fraction", async () => {
    const prices = createBeloPriceSource({ fetch: asFetch(okFetch()), now: clock().now });
    const q = await prices.getQuote("USDT", "COLt", "100");
    expect(q).not.toBeNull();
    expect(q!.source).toBe("live");
    expect(q!.fetchedAt).toBe("2026-11-28T12:00:00.000Z");
    expect(q!.mid).toBe("3450");
    expect(Number(q!.spread)).toBeCloseTo(100 / 3500, 12); // fraction, not the API's percent
    expect(q!.amountOut).toBe("340000");
  });

  it("caches for 60 s and refreshes after", async () => {
    const c = clock();
    const f = okFetch();
    const prices = createBeloPriceSource({ fetch: asFetch(f), now: c.now });
    await prices.getPrices();
    c.advance(PRICE_CACHE_MS - 1);
    await prices.getPrices();
    expect(f).toHaveBeenCalledTimes(1);
    c.advance(1);
    await prices.getPrices();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("shares one request between concurrent calls", async () => {
    const f = okFetch();
    const prices = createBeloPriceSource({ fetch: asFetch(f), now: clock().now });
    await Promise.all([prices.getPrices(), prices.getPrices(), prices.getQuote("USDT", "COLt", "1")]);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a network error", () => vi.fn(async () => { throw new TypeError("fetch failed"); })],
    ["HTTP 503", () => vi.fn(async () => new Response("down", { status: 503 }))],
    ["invalid JSON", () => vi.fn(async () => new Response("<html>", { status: 200 }))],
    ["no valid pairs", () => okFetch([{ pairCode: "bad", bid: "x", ask: "y" }])],
  ])("falls back to the snapshot on %s", async (_name, make) => {
    const prices = createBeloPriceSource({ fetch: asFetch(make()), now: clock().now });
    const q = await prices.getQuote("USDT", "COLt", "100");
    expect(q).not.toBeNull();
    expect(q!.source).toBe("snapshot");
    expect(q!.fetchedAt).toBe(snapshotPrices().fetchedAt);
  });

  it("falls back on timeout", async () => {
    const slow = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_res, rej) =>
          init?.signal?.addEventListener("abort", () => rej(new DOMException("timeout", "TimeoutError"))),
        ),
    );
    const prices = createBeloPriceSource({ fetch: asFetch(slow), timeoutMs: 20, now: clock().now });
    expect((await prices.getPrices()).source).toBe("snapshot");
  });

  it("does not call a downed API on every request, and recovers later", async () => {
    const c = clock();
    let up = false;
    const f = vi.fn(async () => (up ? new Response(JSON.stringify(PAIRS)) : new Response("", { status: 500 })));
    const prices = createBeloPriceSource({ fetch: asFetch(f), now: c.now });
    expect((await prices.getPrices()).source).toBe("snapshot");
    expect((await prices.getPrices()).source).toBe("snapshot");
    expect(f).toHaveBeenCalledTimes(1);
    up = true;
    c.advance(RETRY_AFTER_FAILURE_MS);
    expect((await prices.getPrices()).source).toBe("live");
  });

  it("returns null when there is no direct pair", async () => {
    const prices = createBeloPriceSource({ fetch: asFetch(okFetch()), now: clock().now });
    expect(await prices.getQuote("BTC", "COLt", "1")).toBeNull();
  });

  it("the snapshot quotes USDT/COLt", () => {
    expect(snapshotPrices().book.has("USDT/COLt")).toBe(true);
  });
});

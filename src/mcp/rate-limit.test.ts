import { describe, expect, it } from "vitest";
import { createRateLimiter, DEFAULT_PROPOSALS_PER_MINUTE, proposalsPerMinuteFromEnv } from "./rate-limit";

describe("rate limiter", () => {
  it("lets `limit` attempts through per window and says when to retry", () => {
    let now = 1_000;
    const limiter = createRateLimiter({ limit: 3, now: () => now });
    expect([limiter.take("a"), limiter.take("a"), limiter.take("a")]).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(limiter.take("a")).toEqual({ ok: false, retryAfterSeconds: 60 });

    now += 59_500;
    expect(limiter.take("a")).toEqual({ ok: false, retryAfterSeconds: 1 });
    now += 500; // the first attempt leaves the window
    expect(limiter.take("a")).toEqual({ ok: true });
  });

  it("keeps a separate count per key and does not count rejected attempts", () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 1, now: () => now });
    expect(limiter.take("a")).toEqual({ ok: true });
    expect(limiter.take("b")).toEqual({ ok: true });
    expect(limiter.take("a").ok).toBe(false);
    expect(limiter.take("a").ok).toBe(false);
    now = 60_001;
    expect(limiter.take("a")).toEqual({ ok: true });
  });

  it("reads the cap from MCP_PROPOSALS_PER_MINUTE, with 10 as the fallback", () => {
    expect(proposalsPerMinuteFromEnv("25")).toBe(25);
    for (const bad of [undefined, "", "0", "-3", "2.5", "diez"]) {
      expect(proposalsPerMinuteFromEnv(bad)).toBe(DEFAULT_PROPOSALS_PER_MINUTE);
    }
  });
});

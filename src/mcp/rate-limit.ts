// Cap on proposals per minute per agent token (docs/arquitectura.md §11: "abuso del link público").
//
// In memory, with a sliding window. On Vercel each instance keeps its own count, so the cap is per
// instance: enough to stop a leaked token from flooding the record in the demo. Once operations live
// in Postgres (#9), the count can come from the record itself and hold across instances.

export type RateDecision = { ok: true } | { ok: false; retryAfterSeconds: number };

export type RateLimiter = {
  readonly limit: number;
  /** Counts one attempt for `key` and says whether it fits in the window. */
  take(key: string): RateDecision;
};

export const DEFAULT_PROPOSALS_PER_MINUTE = 10;

export function createRateLimiter({
  limit,
  windowMs = 60_000,
  now = Date.now,
}: {
  limit: number;
  windowMs?: number;
  now?: () => number;
}): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    limit,
    take(key) {
      const at = now();
      const recent = (hits.get(key) ?? []).filter((t) => t > at - windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((recent[0] + windowMs - at) / 1000)) };
      }
      recent.push(at);
      hits.set(key, recent);
      return { ok: true };
    },
  };
}

/** MCP_PROPOSALS_PER_MINUTE, or 10 when it is missing or not a positive integer. */
export function proposalsPerMinuteFromEnv(value = process.env.MCP_PROPOSALS_PER_MINUTE): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_PROPOSALS_PER_MINUTE;
}

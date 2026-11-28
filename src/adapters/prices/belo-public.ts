import snapshot from "../../../data/price-snapshot.json";
import { buildQuote, parsePriceList, type PriceBook, type Quote, type QuoteSource } from "@/domain/quote";
import type { Amount } from "@/domain/money";

// Prices adapter for Belo's public API (docs/arquitectura.md §10).
// - Live prices from GET https://api.belo.app/public/price, cached 60 s in memory per instance.
// - If the API fails (network, timeout, non-2xx, bad JSON or no valid pairs), it falls back to
//   data/price-snapshot.json and marks the quote with source = "snapshot".
// - `mid` and `spread` (as a fraction) come from buildQuote; the API's own `spread` (a percent)
//   is never used.

export const BELO_PRICE_URL = "https://api.belo.app/public/price";
export const PRICE_CACHE_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 4_000;
/** After a failure, wait this long before calling the API again, so a downed API does not slow every call. */
export const RETRY_AFTER_FAILURE_MS = 10_000;

export type PriceSnapshot = { book: PriceBook; source: QuoteSource; fetchedAt: string };

export type BeloPriceOptions = {
  url?: string;
  cacheMs?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
};

export type BeloPriceSource = {
  /** Current price book: live when possible, the snapshot otherwise. Never throws. */
  getPrices(): Promise<PriceSnapshot>;
  /** Quote for converting `amount` of `from` into `to`. null when there is no direct pair. */
  getQuote(from: string, to: string, amount: Amount): Promise<Quote | null>;
  /** Drops the cache (tests and manual refresh). */
  clear(): void;
};

const SNAPSHOT: PriceSnapshot = {
  book: parsePriceList(snapshot.pairs),
  source: "snapshot",
  fetchedAt: snapshot.fetched_at,
};

export function snapshotPrices(): PriceSnapshot {
  return SNAPSHOT;
}

export function createBeloPriceSource(options: BeloPriceOptions = {}): BeloPriceSource {
  const url = options.url ?? BELO_PRICE_URL;
  const cacheMs = options.cacheMs ?? PRICE_CACHE_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doFetch: typeof fetch = options.fetch ?? ((input, init) => fetch(input, init));
  const now = options.now ?? Date.now;

  let live: { prices: PriceSnapshot; at: number } | null = null;
  let failedAt: number | null = null;
  let inFlight: Promise<PriceSnapshot> | null = null;

  async function fetchLive(): Promise<PriceSnapshot | null> {
    try {
      const res = await doFetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      if (!res.ok) return null;
      const book = parsePriceList(await res.json());
      if (book.size === 0) return null;
      return { book, source: "live", fetchedAt: new Date(now()).toISOString() };
    } catch {
      return null;
    }
  }

  async function getPrices(): Promise<PriceSnapshot> {
    const t = now();
    if (live && t - live.at < cacheMs) return live.prices;
    if (failedAt !== null && t - failedAt < RETRY_AFTER_FAILURE_MS) return SNAPSHOT;
    if (inFlight) return inFlight;

    inFlight = fetchLive().then((prices) => {
      inFlight = null;
      if (prices) {
        live = { prices, at: now() };
        failedAt = null;
        return prices;
      }
      failedAt = now();
      return SNAPSHOT;
    });
    return inFlight;
  }

  return {
    getPrices,
    async getQuote(from, to, amount) {
      const { book, source, fetchedAt } = await getPrices();
      return buildQuote(book, from, to, amount, { source, fetchedAt });
    },
    clear() {
      live = null;
      failedAt = null;
      inFlight = null;
    },
  };
}

/** Shared instance for the app (one cache per server instance). */
export const beloPrices = createBeloPriceSource();

import { z } from "zod";
import { Decimal, dec, toAmount, type Amount } from "@/domain/money";

// Cotizaciones a partir de GET https://api.belo.app/public/price.
// Ojo: el campo `spread` de la API viene en PORCENTAJE sobre el ask ("2.2246" = 2,22 %),
// mientras que `spread_max` del mandato es una FRACCIÓN ("0.025"). Por eso aquí no se usa
// el `spread` de la API: se calcula como fracción, (ask − bid) / ask.

const positiveDecimal = z.string().regex(/^\d+(\.\d+)?$/);

const rawPairSchema = z.object({
  pairCode: z.string().regex(/^[^/]+\/[^/]+$/),
  bid: positiveDecimal,
  ask: positiveDecimal,
});

export type PricePair = { pairCode: string; base: string; quote: string; bid: Amount; ask: Amount };

/** Pares indexados por "BASE/QUOTE". La API repite algunos pares: se queda el primero. */
export type PriceBook = Map<string, PricePair>;

export function parsePriceList(raw: unknown): PriceBook {
  const book: PriceBook = new Map();
  if (!Array.isArray(raw)) return book;
  for (const item of raw) {
    const parsed = rawPairSchema.safeParse(item);
    if (!parsed.success) continue;
    const { pairCode, bid, ask } = parsed.data;
    if (!dec(bid).gt(0) || dec(ask).lt(bid)) continue;
    if (book.has(pairCode)) continue;
    const [base, quote] = pairCode.split("/");
    book.set(pairCode, { pairCode, base, quote, bid, ask });
  }
  return book;
}

export type QuoteSource = "live" | "snapshot";

export type Quote = {
  pair: string;
  from: string;
  to: string;
  /** sell: se vende `from` al bid (par FROM/TO). buy: se compra `to` al ask (par TO/FROM). */
  side: "sell" | "buy";
  amountIn: Amount;
  amountOut: Amount;
  /** Unidades de `to` por 1 de `from`, a la tasa ejecutada. */
  rate: Amount;
  /** Unidades de `to` por 1 de `from`, al precio medio. */
  midRate: Amount;
  bid: Amount;
  ask: Amount;
  mid: Amount;
  /** Fracción: 0.0222 = 2,22 %. Se compara con `spread_max`. */
  spread: Amount;
  /** En `to`: lo que se deja de recibir frente al precio medio. Siempre ≥ 0. */
  cost: Amount;
  source: QuoteSource;
  fetchedAt: string;
};

function pairFor(book: PriceBook, from: string, to: string) {
  const direct = book.get(`${from}/${to}`);
  if (direct) return { pair: direct, side: "sell" as const };
  const inverse = book.get(`${to}/${from}`);
  if (inverse) return { pair: inverse, side: "buy" as const };
  return null;
}

/**
 * Cotiza convertir `amountIn` de `from` a `to` con un par directo (sin rutas cruzadas,
 * que pagarían dos spreads). Devuelve null si no hay par.
 */
export function buildQuote(
  book: PriceBook,
  from: string,
  to: string,
  amountIn: Amount,
  meta: { source: QuoteSource; fetchedAt: string },
): Quote | null {
  if (from === to) return null;
  const found = pairFor(book, from, to);
  if (!found) return null;

  const { pair, side } = found;
  const bid = dec(pair.bid);
  const ask = dec(pair.ask);
  const mid = bid.plus(ask).div(2);
  const one = new Decimal(1);

  const rate = side === "sell" ? bid : one.div(ask);
  const midRate = side === "sell" ? mid : one.div(mid);
  const amount = dec(amountIn);
  const out = amount.times(rate);

  return {
    pair: pair.pairCode,
    from,
    to,
    side,
    amountIn: toAmount(amount),
    amountOut: toAmount(out),
    rate: toAmount(rate),
    midRate: toAmount(midRate),
    bid: pair.bid,
    ask: pair.ask,
    mid: toAmount(mid),
    spread: toAmount(ask.minus(bid).div(ask)),
    cost: toAmount(amount.times(midRate).minus(out)),
    source: meta.source,
    fetchedAt: meta.fetchedAt,
  };
}

/** Equivalente de `amount` en la moneda base, al precio medio. null si no hay par. */
export function toBase(book: PriceBook, amount: Amount, currency: string, baseCurrency: string): Amount | null {
  if (currency === baseCurrency) return toAmount(amount);
  const found = pairFor(book, currency, baseCurrency);
  if (!found) return null;
  const mid = dec(found.pair.bid).plus(found.pair.ask).div(2);
  const midRate = found.side === "sell" ? mid : new Decimal(1).div(mid);
  return toAmount(dec(amount).times(midRate));
}

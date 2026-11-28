import { Decimal, dec, formatAmount, formatPercent } from "@/domain/money";

// Real annual yield rates per currency, as read from belo's MCP. In belo the yield is earned on the
// available balance of each currency: there is no separate pocket and nothing here moves money.
// Rates are decimal strings holding a fraction ("0.1423" = 14,23 % a year). Never floats.

export const YIELD_RATES_AS_OF = "2026-11-28";
export const YIELD_RATES_SOURCE = "MCP de belo";

export type YieldRate = {
  /** Fixed annual rate as a fraction, WITHOUT temporary campaigns: estimates use only this one. */
  rate: string;
  /** Total rate while a temporary campaign lasts, when there is one. Shown, never projected. */
  campaignTotal?: string;
  /** What the campaign is, so the agent never presents it as permanent. */
  campaignNote?: string;
};

export const YIELD_RATES: Readonly<Record<string, YieldRate>> = {
  COLt: { rate: "0.1423" },
  ARGt: { rate: "0.19" },
  BRAt: { rate: "0.173" },
  MEXt: { rate: "0.045" },
  USDT: {
    rate: "0.0332",
    campaignTotal: "0.10",
    campaignNote: "la estimación usa solo la tasa fija; con la campaña temporal de belo hoy llega a 10 %, pero puede terminar",
  },
  USDC: { rate: "0.0232" },
};

/** Goes with every rate or estimate shown (CLAUDE.md, rule 9). */
export const YIELD_RISK_NOTICE =
  "Es el producto de rendimientos de Belo: tiene riesgo, no está garantizado y la tasa puede cambiar.";

export type YieldInfo = {
  currency: string;
  /** Annual rate as a fraction string. */
  rate: string;
  /** Annual rate for display, "14,23 %". */
  ratePct: string;
  temporary: boolean;
  note: string | null;
  asOf: string;
  source: string;
};

export function yieldInfo(currency: string): YieldInfo | null {
  const entry = YIELD_RATES[currency];
  if (!entry) return null;
  return {
    currency,
    rate: entry.rate,
    ratePct: formatPercent(entry.rate),
    temporary: entry.campaignTotal !== undefined,
    note: entry.campaignNote ?? null,
    asOf: YIELD_RATES_AS_OF,
    source: YIELD_RATES_SOURCE,
  };
}

/** Short text for a currency: "14,23 % anual", or "3,32 % anual (10,00 % con una campaña temporal)". */
export function yieldRateText(currency: string): string | null {
  const entry = YIELD_RATES[currency];
  if (!entry) return null;
  const campaign = entry.campaignTotal ? ` (${formatPercent(entry.campaignTotal)} con una campaña temporal)` : "";
  return `${formatPercent(entry.rate)} anual${campaign}`;
}

/** Simple yearly estimate for a balance: amount x fixed rate, no compounding, no campaigns. null when the currency has no rate. */
export function estimateYearlyYield(amount: Decimal.Value, currency: string): string | null {
  const entry = YIELD_RATES[currency];
  if (!entry) return null;
  return dec(amount).times(entry.rate).toDecimalPlaces(18, Decimal.ROUND_HALF_UP).toFixed();
}

/** "~$1.138.400 al año (14,23 % anual)". */
export function yearlyYieldText(amount: Decimal.Value, currency: string): string | null {
  const est = estimateYearlyYield(amount, currency);
  const rate = yieldRateText(currency);
  return est && rate ? `~${formatAmount(est, currency)} al año (${rate})` : null;
}

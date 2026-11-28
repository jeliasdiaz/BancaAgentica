import { Decimal, dec, formatAmount, formatPercent } from "@/domain/money";

// Real annual yield rates per currency, as read from belo's MCP. In belo the yield is earned on the
// available balance of each currency: there is no separate pocket and nothing here moves money.
// Rates are decimal strings holding a fraction ("0.1423" = 14,23 % a year). Never floats.

export const YIELD_RATES_AS_OF = "2026-11-28";
export const YIELD_RATES_SOURCE = "MCP de belo";

export type YieldRate = {
  /** Total annual rate as a fraction, campaign included. */
  rate: string;
  /** Part of `rate` that comes from a temporary campaign, when there is one. */
  campaignRate?: string;
  /** What the campaign is, so the agent never presents it as permanent. */
  campaignNote?: string;
};

export const YIELD_RATES: Readonly<Record<string, YieldRate>> = {
  COLt: { rate: "0.1423" },
  ARGt: { rate: "0.19" },
  BRAt: { rate: "0.173" },
  MEXt: { rate: "0.045" },
  USDT: {
    rate: "0.10",
    campaignRate: "0.0667",
    campaignNote: "3,32 % fijo + 6,67 % de campaña temporal de belo; la campaña puede terminar y la tasa bajar a 3,32 %",
  },
  USDC: { rate: "0.0232" },
};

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
    temporary: entry.campaignRate !== undefined,
    note: entry.campaignNote ?? null,
    asOf: YIELD_RATES_AS_OF,
    source: YIELD_RATES_SOURCE,
  };
}

/** Short text for a currency: "14,23 % anual", or "10,00 % anual (incluye campaña temporal)". */
export function yieldRateText(currency: string): string | null {
  const info = yieldInfo(currency);
  if (!info) return null;
  return `${info.ratePct} anual${info.temporary ? " (incluye campaña temporal)" : ""}`;
}

/** Simple yearly estimate for a balance: amount x rate, no compounding. null when the currency has no rate. */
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

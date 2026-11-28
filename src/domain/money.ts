import Decimal from "decimal.js";

// Montos: en la base son numeric(38,18); en TypeScript viajan como string y se operan con Decimal.
Decimal.set({ precision: 50, rounding: Decimal.ROUND_HALF_EVEN, toExpNeg: -40, toExpPos: 40 });

export { Decimal };

/** Monto decimal en texto, sin exponente: "1800000", "113.65". */
export type Amount = string;

const DECIMAL_RE = /^\d+(\.\d+)?$/;

export function isDecimalString(value: string): boolean {
  return DECIMAL_RE.test(value);
}

/** true si es un decimal en texto y mayor que cero. */
export function isPositiveAmount(value: string): boolean {
  return isDecimalString(value) && new Decimal(value).gt(0);
}

/**
 * Monto que cabe en numeric(38,18) sin redondearse: positivo, máximo 18 decimales y 20 enteros.
 * Un monto con más decimales se truncaría en la base y podría quedar en 0.
 */
export function isStorableAmount(value: string): boolean {
  if (!isPositiveAmount(value)) return false;
  const [whole, fraction = ""] = value.split(".");
  return fraction.length <= 18 && whole.replace(/^0+(?=\d)/, "").length <= 20;
}

/** true si es un decimal en texto, mayor o igual que cero (contexto del motor: saldos, salidas). */
export function isNonNegativeAmount(value: unknown): boolean {
  return typeof value === "string" && isDecimalString(value);
}

export function dec(value: Decimal.Value): Decimal {
  return new Decimal(value);
}

/** Decimal → texto apto para numeric(38,18): trunca a 18 decimales, sin exponente. */
export function toAmount(value: Decimal.Value, decimals = 18): Amount {
  return new Decimal(value).toDecimalPlaces(decimals, Decimal.ROUND_DOWN).toFixed();
}

type DisplayRule = { decimals: number; prefix?: string };

// COLt es la moneda base de la demo: se muestra como pesos ("$1.800.000").
const DISPLAY: Record<string, DisplayRule> = {
  COLt: { decimals: 0, prefix: "$" },
  USDT: { decimals: 2 },
  USDC: { decimals: 2 },
  BTC: { decimals: 8 },
  ETH: { decimals: 6 },
};

/** Formato para mostrar a la persona: "$1.800.000", "113,65 USDT". */
export function formatAmount(amount: Decimal.Value, currency: string): string {
  const rule = DISPLAY[currency] ?? { decimals: 2 };
  const rounded = new Decimal(amount).toDecimalPlaces(rule.decimals, Decimal.ROUND_HALF_UP).toNumber();
  const text = new Intl.NumberFormat("es-CO", {
    minimumFractionDigits: rule.decimals,
    maximumFractionDigits: rule.decimals,
    useGrouping: "always",
  }).format(rounded);
  return rule.prefix ? `${rule.prefix}${text}` : `${text} ${currency}`;
}

/** Fracción → porcentaje legible: "0.0222" → "2,22 %". */
export function formatPercent(fraction: Decimal.Value, decimals = 2): string {
  const pct = new Decimal(fraction).times(100).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
  const text = new Intl.NumberFormat("es-CO", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(pct);
  return `${text} %`;
}

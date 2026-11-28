import { describe, expect, it } from "vitest";
import snapshot from "../../data/price-snapshot.json";
import { dec, formatAmount, formatPercent } from "./money";
import { buildQuote, parsePriceList, toBase } from "./quote";

const META = { source: "snapshot" as const, fetchedAt: "2026-11-27T00:00:00Z" };
const BOOK = parsePriceList([
  { pairCode: "USDT/COLt", bid: "3441.24", ask: "3519.535595105" },
  { pairCode: "USDT/COLt", bid: "1", ask: "1" }, // la API repite pares: gana el primero
  { pairCode: "roto", bid: "1", ask: "2" },
  { pairCode: "X/Y", bid: "5", ask: "4" }, // ask < bid: se descarta
]);

describe("libro de precios", () => {
  it("deduplica y descarta lo inválido", () => {
    expect([...BOOK.keys()]).toEqual(["USDT/COLt"]);
    expect(BOOK.get("USDT/COLt")?.bid).toBe("3441.24");
  });

  it("la foto de respaldo trae el par USDT/COLt", () => {
    const book = parsePriceList(snapshot.pairs);
    expect(book.has("USDT/COLt")).toBe(true);
  });

  it("el spread calculado es el de la API dividido por 100 (fracción, no porcentaje)", () => {
    for (const raw of snapshot.pairs.slice(0, 40)) {
      const book = parsePriceList([raw]);
      const pair = book.get(raw.pairCode);
      if (!pair || pair.base === pair.quote) continue;
      const q = buildQuote(book, pair.base, pair.quote, "1", META)!;
      expect(Number(q.spread)).toBeCloseTo(Number(raw.spread) / 100, 9);
    }
  });
});

describe("cotizaciones", () => {
  it("COLt → USDT compra al ask", () => {
    const q = buildQuote(BOOK, "COLt", "USDT", "400000", META)!;
    expect(q.side).toBe("buy");
    expect(Number(q.amountOut)).toBeCloseTo(400000 / 3519.535595105, 10);
    expect(Number(q.spread)).toBeCloseTo(0.022246, 5);
    expect(dec(q.cost).gt(0)).toBe(true);
  });

  it("USDT → COLt vende al bid y el costo es monto × (medio − bid)", () => {
    const q = buildQuote(BOOK, "USDT", "COLt", "100", META)!;
    expect(q.side).toBe("sell");
    expect(q.amountOut).toBe("344124");
    const mid = (3441.24 + 3519.535595105) / 2;
    expect(Number(q.cost)).toBeCloseTo(100 * (mid - 3441.24), 6);
  });

  it("sin par directo no cotiza", () => {
    expect(buildQuote(BOOK, "COLt", "BRAt", "1000", META)).toBeNull();
    expect(buildQuote(BOOK, "COLt", "COLt", "1000", META)).toBeNull();
  });

  it("equivalente en moneda base al precio medio", () => {
    expect(toBase(BOOK, "1800000", "COLt", "COLt")).toBe("1800000");
    expect(Number(toBase(BOOK, "10", "USDT", "COLt"))).toBeCloseTo(10 * ((3441.24 + 3519.535595105) / 2), 6);
    expect(toBase(BOOK, "10", "BTC", "COLt")).toBeNull();
  });
});

describe("formatos", () => {
  it("pesos y dólares", () => {
    expect(formatAmount("1800000", "COLt")).toBe("$1.800.000");
    expect(formatAmount("113.6514", "USDT")).toBe("113,65 USDT");
    expect(formatAmount("1500", "COLt")).toBe("$1.500");
    expect(formatPercent("0.022246")).toBe("2,22 %");
  });
});

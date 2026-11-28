import { describe, expect, it } from "vitest";
import { YIELD_RATES, YIELD_RISK_NOTICE, estimateYearlyYield, yieldInfo, yieldRateText, yearlyYieldText } from "./yield-rates";

describe("yield rates (source: belo MCP, 2026-11-28)", () => {
  it("holds the real rates as decimal strings, never floats", () => {
    for (const r of Object.values(YIELD_RATES)) expect(typeof r.rate).toBe("string");
    expect(yieldInfo("COLt")).toMatchObject({ ratePct: "14,23 %", asOf: "2026-11-28", source: "MCP de belo", temporary: false });
    expect(yieldInfo("ARGt")?.ratePct).toBe("19,00 %");
    expect(yieldInfo("BRAt")?.ratePct).toBe("17,30 %");
    expect(yieldInfo("MEXt")?.ratePct).toBe("4,50 %");
    expect(yieldInfo("USDC")?.ratePct).toBe("2,32 %");
  });

  it("shows the USDT campaign as temporary and never projects it over a year", () => {
    const usdt = yieldInfo("USDT");
    expect(usdt).toMatchObject({ ratePct: "3,32 %", temporary: true });
    expect(usdt?.note).toContain("temporal");
    expect(yieldRateText("USDT")).toBe("3,32 % anual (10,00 % con una campaña temporal)");
    expect(estimateYearlyYield("1500", "USDT")).toBe("49.8");
  });

  it("carries a risk notice", () => {
    expect(YIELD_RISK_NOTICE).toContain("tiene riesgo");
  });

  it("returns null for a currency without a known rate", () => {
    expect(yieldInfo("ZZZ")).toBeNull();
    expect(estimateYearlyYield("100", "ZZZ")).toBeNull();
  });

  it("estimates the year with exact decimal math", () => {
    expect(estimateYearlyYield("8000000", "COLt")).toBe("1138400");
    expect(estimateYearlyYield("100", "USDT")).toBe("3.32");
    expect(yearlyYieldText("8000000", "COLt")).toContain("14,23 % anual");
  });
});

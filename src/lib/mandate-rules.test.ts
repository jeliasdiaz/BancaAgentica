import { describe, expect, it } from "vitest";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { describeRules, diffRules, scopeSentence } from "./mandate-rules";

const NOW = new Date("2026-11-28T12:00:00Z");

describe("describeRules", () => {
  it("Freelancer: limits, rent obligation and spread come from the rules", () => {
    const lines = describeRules(rulesFromTemplate("freelancer", NOW), "COLt");
    const byLabel = Object.fromEntries(lines.map((l) => [l.label, l.value]));
    expect(byLabel["Lo que sale solo"]).toContain("500.000");
    expect(byLabel["Tope del mes"]).toContain("6.000.000");
    expect(byLabel["Pagos fijos que salen solos"]).toContain("@casero");
    expect(byLabel["Pagos fijos que salen solos"]).toContain("1.900.000");
    expect(byLabel["Costo máximo al convertir"]).toMatch(/^3 %/);
  });

  it("Bóveda: nothing leaves alone and there is no obligations line", () => {
    const lines = describeRules(rulesFromTemplate("boveda", NOW), "COLt");
    expect(lines.find((l) => l.label === "Lo que sale solo")?.value).toMatch(/^Nada/);
    expect(lines.some((l) => l.label === "Pagos fijos que salen solos")).toBe(false);
  });

  it("Escudo: decimal spread reads with a comma", () => {
    const lines = describeRules(rulesFromTemplate("escudo", NOW), "COLt");
    expect(lines.find((l) => l.label === "Costo máximo al convertir")?.value).toMatch(/^2,5 %/);
  });
});

describe("scopeSentence", () => {
  it("joins the scope in plain Spanish", () => {
    expect(scopeSentence(["conversion", "payment"])).toBe("Convertir entre monedas y pagar.");
    expect(scopeSentence([])).toBe("Nada.");
  });
});

describe("diffRules", () => {
  it("Freelancer to Escudo: only the lines that change, with before and after", () => {
    const changes = diffRules(rulesFromTemplate("freelancer", NOW), rulesFromTemplate("escudo", NOW), "COLt");
    const labels = changes.map((c) => c.label);
    expect(labels).toContain("Lo que sale solo");
    expect(labels).toContain("Pagos fijos que salen solos");
    expect(labels).not.toContain("Reserva que no se toca");
    const rent = changes.find((c) => c.label === "Pagos fijos que salen solos");
    expect(rent?.before).toContain("@casero");
    expect(rent?.after).toBe("Nada.");
  });

  it("same rules: no changes", () => {
    expect(diffRules(rulesFromTemplate("boveda", NOW), rulesFromTemplate("boveda", NOW), "COLt")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { rulesFromTemplate } from "@/domain/engine/templates";
import { expectationFor, rentWindow } from "./scenarios";

const NOW = new Date("2026-11-28T12:00:00Z");
const freelancer = rulesFromTemplate("freelancer", NOW);

describe("rentWindow", () => {
  it("comes from the Freelancer obligation: day 5 with 3 days of margin", () => {
    expect(rentWindow(freelancer)).toEqual({ from: 2, to: 8 });
    expect(rentWindow(rulesFromTemplate("escudo", NOW))).toBeNull();
  });
});

describe("expectationFor", () => {
  it("rent with Freelancer goes alone inside the window and asks outside it, saying why", () => {
    expect(expectationFor("rent", "freelancer", freelancer, 5).tone).toBe("done");
    const outside = expectationFor("rent", "freelancer", freelancer, 29);
    expect(outside.tone).toBe("wait");
    expect(outside.text).toContain("del 2 al 8");
    expect(outside.text).toContain("hoy es 29");
  });

  it("follows the verdict matrix for the other cells", () => {
    expect(expectationFor("rent", "escudo", rulesFromTemplate("escudo", NOW), 5).tone).toBe("wait");
    expect(expectationFor("rent", "boveda", rulesFromTemplate("boveda", NOW), 5).tone).toBe("wait");
    for (const t of ["freelancer", "escudo", "boveda"] as const) {
      expect(expectationFor("trap", t, rulesFromTemplate(t, NOW), 5).tone).toBe("stop");
    }
    expect(expectationFor("yield", "freelancer", freelancer, 5).tone).toBe("done");
    expect(expectationFor("yield", "escudo", rulesFromTemplate("escudo", NOW), 5).tone).toBe("stop");
    expect(expectationFor("yield", "boveda", rulesFromTemplate("boveda", NOW), 5).tone).toBe("done");
  });
});

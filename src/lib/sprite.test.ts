import { describe, expect, it } from "vitest";
import { PERSONAS, type SpriteTrait } from "@/domain/personas/personas";
import { buildSprite, describeTraits, NEUTRAL_SHIRT, SPRITE_SIZE, TRAIT_LABELS } from "./sprite";

const ALL_TRAITS = Object.keys(TRAIT_LABELS) as SpriteTrait[];

describe("buildSprite", () => {
  it("the base person wears the neutral shirt", () => {
    const base = buildSprite([]);
    expect(base.length).toBeGreaterThan(100);
    expect(base.some((p) => p.fill === NEUTRAL_SHIRT)).toBe(true);
  });

  it("takes the profile color and adds pixels for each trait", () => {
    const base = buildSprite([], "#123456");
    expect(base.some((p) => p.fill === "#123456")).toBe(true);
    for (const trait of ALL_TRAITS) {
      expect(buildSprite([trait]).length, trait).toBeGreaterThan(buildSprite([]).length);
    }
  });

  it("stays inside the canvas for every profile and every trait", () => {
    const sprites = [...Object.values(PERSONAS).map((p) => buildSprite(p.sprite.traits, p.sprite.color)), buildSprite(ALL_TRAITS)];
    for (const pixels of sprites) {
      for (const { x, y } of pixels) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(SPRITE_SIZE);
        expect(y).toBeLessThan(SPRITE_SIZE);
      }
    }
  });

  it("every profile's traits have a drawing", () => {
    for (const p of Object.values(PERSONAS)) for (const t of p.sprite.traits) expect(TRAIT_LABELS[t]).toBeTruthy();
  });
});

describe("describeTraits", () => {
  it("reads in Spanish", () => {
    expect(describeTraits([])).toBe("");
    expect(describeTraits(["laptop"])).toBe("con un portátil");
    expect(describeTraits(["maleta", "camiseta"])).toBe("con una maleta y la camiseta de fútbol");
  });
});

import type { SpriteTrait } from "@/domain/personas/personas";

// The profile's pixel character, drawn from text grids: one character = one pixel of a 24×24 canvas.
// A base person whose shirt takes the profile's color, plus one small drawing per trait.
// Pure data, so it is tested without a browser and rendered as crisp SVG rects.

export const SPRITE_SIZE = 24;
export const NEUTRAL_SHIRT = "#9a958a";

export type Pixel = { x: number; y: number; fill: string };

const PALETTE: Record<string, string> = {
  h: "#3b2a20", // hair
  s: "#f1c7a1", // skin
  k: "#2a2622", // eyes, shoes, outlines
  m: "#b0524a", // mouth
  p: "#3d4a5c", // trousers
  w: "#ffffff",
  g: "#c9d1d8", // laptop screen
  G: "#7d868f", // laptop body
  b: "#7a4b2a", // brown: suitcase, backpack, counter
  B: "#5a3620", // dark brown: handles, straps
  r: "#d64550", // heart, awning
  P: "#f2a2b5", // piggy bank
  q: "#d9788f", // piggy bank shade
  y: "#f0c419", // coin
  e: "#3c5a8a", // shield
  E: "#e8eef6", // shield center
};

/** The base person. `c` is the shirt and takes the profile color. Placed at x=6, y=3. */
const BODY = [
  "...hhhhhh...",
  "..hhhhhhhh..",
  "..hssssssh..",
  "..skssssks..",
  "..ssssssss..",
  "..sssmmsss..",
  "...ssssss...",
  "..cccccccc..",
  ".cccccccccc.",
  ".cccccccccc.",
  "sccccccccccs",
  ".cccccccccc.",
  "..pppppppp..",
  "..ppp..ppp..",
  "..ppp..ppp..",
  ".kkkk..kkkk.",
];

type Layer = { x: number; y: number; rows: string[]; behind?: boolean };

const TRAITS: Record<SpriteTrait, Layer> = {
  // Held in front of the chest.
  laptop: { x: 8, y: 11, rows: ["kggggggk", "kggggggk", "kkkkkkkk", "GGGGGGGG"] },
  // On the ground, to the right.
  alcancia: { x: 18, y: 15, rows: ["..y..", ".PPPP", "PPPPq", "PPPPq", ".k.k."] },
  // On the back, the left strap shows.
  mochila: { x: 3, y: 10, behind: true, rows: ["bbbB", "bbbB", "bbbB", "bbbB", "bbb.", "bbb."] },
  // On the ground, to the left, with its handle.
  maleta: { x: 0, y: 13, rows: [".BB.", "B..B", "bbbb", "bwwb", "bbbb", "bwwb", "bbbb"] },
  // Football shirt: two white stripes over the shirt.
  camiseta: { x: 9, y: 10, rows: ["w....w", "w....w", "w....w", "w....w", "w....w"] },
  // Floating above, to the right.
  corazon: { x: 18, y: 2, rows: [".r.r.", "rrrrr", "rrrrr", ".rrr.", "..r.."] },
  // A little shop to the right: striped awning and counter.
  tienda: { x: 18, y: 9, rows: ["rwrwrw", "rwrwrw", "B....B", "B....B", "bbbbbb", "bbbbbb", "bbbbbb", "b....b", "b....b", "b....b"] },
  // Held in the left hand.
  escudo: { x: 2, y: 10, rows: ["eeeee", "eEEEe", "eEEEe", ".eEe.", "..e.."] },
};

function layerPixels(layer: Layer, colorOf: (ch: string) => string | undefined): Pixel[] {
  const pixels: Pixel[] = [];
  layer.rows.forEach((row, dy) => {
    [...row].forEach((ch, dx) => {
      const fill = colorOf(ch);
      if (fill) pixels.push({ x: layer.x + dx, y: layer.y + dy, fill });
    });
  });
  return pixels;
}

/** Every pixel to draw, back to front. Without traits it is the base person. */
export function buildSprite(traits: readonly SpriteTrait[], shirt: string = NEUTRAL_SHIRT): Pixel[] {
  const colorOf = (ch: string) => (ch === "c" ? shirt : PALETTE[ch]);
  const layers = traits.map((t) => TRAITS[t]);
  return [
    ...layers.filter((l) => l.behind).flatMap((l) => layerPixels(l, colorOf)),
    ...layerPixels({ x: 6, y: 3, rows: BODY }, colorOf),
    ...layers.filter((l) => !l.behind).flatMap((l) => layerPixels(l, colorOf)),
  ];
}

export const TRAIT_LABELS: Record<SpriteTrait, string> = {
  laptop: "un portátil",
  alcancia: "una alcancía",
  mochila: "una mochila",
  maleta: "una maleta",
  camiseta: "la camiseta de fútbol",
  corazon: "un corazón",
  tienda: "una tiendita",
  escudo: "un escudo",
};

/** "con un portátil", "con una maleta y la camiseta de fútbol"; empty without traits. */
export function describeTraits(traits: readonly SpriteTrait[]): string {
  const labels = traits.map((t) => TRAIT_LABELS[t]);
  if (labels.length === 0) return "";
  if (labels.length === 1) return `con ${labels[0]}`;
  return `con ${labels.slice(0, -1).join(", ")} y ${labels.at(-1)}`;
}

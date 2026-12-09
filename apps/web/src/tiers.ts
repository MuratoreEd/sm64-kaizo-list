import type { CSSProperties } from "react";

/**
 * Tier of the hardest star on the list; the meter and the difficulty scale are measured against it.
 * The scale has no fixed top, so this follows the loaded list (setTopTier); 22 until then.
 */
let topTier = 22;

/**
 * Difficulty relative to the top tier. Difficulty doubles every 4 tiers (two old half-tiers each),
 * so 1 at the top tier, ½ four tiers below, ¼ eight below.
 */
export const difficulty = (tier: number | null) => (tier == null ? 0 : Math.min(1, 2 ** ((tier - topTier) / 4)));

/**
 * Each tier's colour comes from one continuous ramp (after the GD Demon Ladder's): pale lavender at
 * the floor, warming through lilac and pink to red, then deepening through brick and crimson to wine
 * and plum. Points are [tier, lightness, chroma, hue] in OKLCH, so neighbouring tiers are evenly
 * spaced to the eye. Tiers between points are interpolated; past the last point the hue keeps turning
 * (plum, violet, indigo…) at a steady depth, so every new top tier gets a colour of its own. The
 * hardest tiers stay rich rather than near-black, so they read on the dark background.
 */
const RAMP: [tier: number, l: number, c: number, h: number][] = [
  [1, 0.93, 0.025, 285],
  [4, 0.86, 0.065, 305],
  [8, 0.78, 0.12, 335],
  [12, 0.68, 0.18, 10],
  [16, 0.6, 0.21, 28],
  [20, 0.52, 0.19, 35],
  [24, 0.45, 0.16, 20],
  [28, 0.41, 0.15, 350],
  [32, 0.38, 0.14, 320],
];
/** Hue turn per tier past the end of the ramp. */
const BEYOND_STEP = -7;

function tierLch(tier: number): [number, number, number] {
  const t = Math.max(RAMP[0]![0], tier);
  const last = RAMP[RAMP.length - 1]!;
  if (t >= last[0]) return [last[1], last[2], (((last[3] + BEYOND_STEP * (t - last[0])) % 360) + 360) % 360];
  const i = RAMP.findIndex((p) => p[0] > t);
  const [t0, l0, c0, h0] = RAMP[i - 1]!;
  const [t1, l1, c1, h1] = RAMP[i]!;
  const f = (t - t0) / (t1 - t0);
  const dh = ((h1 - h0 + 540) % 360) - 180; // the short way round the hue circle
  return [l0 + (l1 - l0) * f, c0 + (c1 - c0) * f, (h0 + dh * f + 360) % 360];
}

/** A tier's colour, and the text colour that reads on it. */
export const tierBand = (tier: number | null) => {
  const [l, c, h] = tierLch(tier ?? 1);
  return { color: `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`, ink: l > 0.7 ? "#1d1233" : "#fff" };
};

/** How much of the tier meter is lit: one block per tier, up to the top tier. */
export const meterFill = (tier: number | null) => (tier == null ? 0 : Math.min(1, Math.max(0, tier / topTier)));

/** A star's difficulty (--d, sizes tier numerals), meter fill (--t) and tier colours (--tc, --tink). */
export const tierStyle = (tier: number | null) => {
  const band = tierBand(tier);
  return { "--d": difficulty(tier).toFixed(4), "--t": meterFill(tier).toFixed(4), "--tc": band.color, "--tink": band.ink } as CSSProperties;
};

/** The meter's colour strip: each block in its tier's colour. */
function spectrum(top: number) {
  const stops: string[] = [];
  for (let t = 1; t <= top; t++) stops.push(`${tierBand(t).color} ${(((t - 1) / top) * 100).toFixed(3)}% ${((t / top) * 100).toFixed(3)}%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

function applyTop() {
  const root = document.documentElement.style;
  root.setProperty("--blocks", String(topTier));
  root.setProperty("--tier-spectrum", spectrum(topTier));
}
applyTop();

/** Call with the loaded list's top tier, so meters and numerals scale to it. */
export function setTopTier(top: number) {
  if (!Number.isInteger(top) || top < 1 || top === topTier) return;
  topTier = top;
  applyTop();
}

/** A leaderboard row's share of the leader's points, for the bar behind it. */
export const shareStyle = (points: number, top = 0) => ({ "--d": top > 0 ? (points / top).toFixed(4) : "0" }) as CSSProperties;

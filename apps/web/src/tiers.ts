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
 * Each tier's colour: a sweep right round the colour wheel that heats up as it climbs. The easy tiers
 * are quiet (dusty sage, then green, teal, sky); the middle turns electric (blue, violet, magenta);
 * the hard tiers burn (crimson, red, orange) up to gold, and the hardest go white-hot. Chroma rises
 * with the tier too, so easy stars look calm and hard ones loud. Points are [tier, lightness,
 * chroma, hue] in OKLCH; tiers between points are interpolated, about 15–20° of hue apart, so
 * neighbours are easy to tell apart.
 *
 * Past the last point the scale goes "beyond white-hot": pale, glowing colours whose hue jumps on
 * by 47° a tier, so whatever new top tier appears gets a colour no other tier has.
 */
const RAMP: [tier: number, l: number, c: number, h: number][] = [
  [1, 0.7, 0.045, 150],
  [3, 0.74, 0.11, 158],
  [5, 0.77, 0.12, 190],
  [7, 0.74, 0.13, 228],
  [9, 0.66, 0.17, 262],
  [11, 0.6, 0.22, 295],
  [13, 0.63, 0.26, 330],
  [15, 0.6, 0.24, 8],
  [17, 0.63, 0.23, 30],
  [19, 0.72, 0.19, 55],
  [21, 0.83, 0.17, 85],
  [23, 0.95, 0.07, 100],
];
const BEYOND = { l: 0.9, c: 0.13, step: 47 };

function tierLch(tier: number): [number, number, number] {
  const t = Math.max(RAMP[0]![0], tier);
  const last = RAMP[RAMP.length - 1]!;
  if (t > last[0]) return [BEYOND.l, BEYOND.c, (last[3] + BEYOND.step * (t - last[0])) % 360];
  const i = RAMP.findIndex((p) => p[0] >= t);
  if (RAMP[i]![0] === t) return [RAMP[i]![1], RAMP[i]![2], RAMP[i]![3]];
  const [t0, l0, c0, h0] = RAMP[i - 1]!;
  const [t1, l1, c1, h1] = RAMP[i]!;
  const f = (t - t0) / (t1 - t0);
  const dh = ((h1 - h0 + 540) % 360) - 180; // the short way round the hue circle
  return [l0 + (l1 - l0) * f, c0 + (c1 - c0) * f, (h0 + dh * f + 360) % 360];
}

/** A tier's colour, and the text colour that reads on it. */
export const tierBand = (tier: number | null) => {
  const [l, c, h] = tierLch(tier ?? 1);
  return { color: `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`, ink: l > 0.69 ? "#15112b" : "#fff" };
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

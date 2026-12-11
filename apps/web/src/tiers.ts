import { TIER_STEPS, tierCenter } from "@kaizo/shared";
import type { CSSProperties } from "react";

/**
 * Tier step of the hardest star on the list; the row bars and the difficulty scale are measured
 * against it. The scale has no fixed top, so this follows the loaded list (setTopTier); Low 12 until then.
 */
let topTier = 34;

/**
 * Difficulty relative to the top tier. Difficulty about doubles every 2 whole tiers (6 steps), so 1 at
 * the top tier, ½ two whole tiers below, ¼ four below.
 */
export const difficulty = (tier: number | null) => (tier == null ? 0 : Math.min(1, 2 ** ((tier - topTier) / (2 * TIER_STEPS))));

/**
 * Each tier's colour: a sweep right round the colour wheel that heats up as it climbs. The easy tiers
 * are quiet (dusty sage, then green, teal, sky); the middle turns electric (blue, violet, magenta);
 * the hard tiers burn (crimson, red, orange) up to gold, and the hardest go white-hot. Chroma rises
 * with the tier too, so easy stars look calm and hard ones loud. Points are [tier, lightness,
 * chroma, hue] in OKLCH, keyed by half tiers (1 = sheet rating 1.0, 2 = 1.5, … 23 = 12.0); a tier step
 * takes the colour at the middle of its third, so the three thirds of a whole tier are close cousins
 * and whole tiers are about 25–40° of hue apart.
 *
 * Past the last point the scale goes "beyond white-hot": pale, glowing colours whose hue moves on
 * by 47° every half tier, so whatever new top tier appears gets a colour no other tier has.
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

function tierLch(step: number): [number, number, number] {
  const t = Math.max(RAMP[0]![0], 2 * tierCenter(step) - 1);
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

// ---------- contrast: picked from measured luminance, not guessed from lightness ----------

/** WCAG relative luminance of an OKLCH colour (clipped to sRGB). */
function luminance([l, c, h]: [number, number, number]) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (v: number) => Math.min(1, Math.max(0, v));
  const r = clip(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S);
  const g = clip(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S);
  const bl = clip(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}
const ratio = (y1: number, y2: number) => (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05);
const DARK_INK = "#15112b";
const DARK_INK_Y = 0.00735; // luminance of #15112b
const WHITE_Y = 1;
const HAZE_Y = 0.8695; // the light page, #eef0f3
const oklch = ([l, c, h]: [number, number, number]) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;

/**
 * Text on a tier colour (chips, badges, picked vote buttons) must reach 4.5:1. The text colour is
 * whichever of dark or white reads better; if neither quite does, the chip's own colour moves a
 * little lighter (under dark text) or darker (under white text) until it does. Hue and chroma stay,
 * so the chip is still recognisably its tier.
 */
function chip(lch: [number, number, number]) {
  let [l, c, h] = lch;
  const dark = ratio(luminance(lch), DARK_INK_Y) >= ratio(luminance(lch), WHITE_Y);
  const target = 4.6;
  for (let i = 0; i < 40; i++) {
    const y = luminance([l, c, h]);
    if (ratio(y, dark ? DARK_INK_Y : WHITE_Y) >= target) break;
    l += dark ? 0.005 : -0.005;
  }
  return { chip: oklch([l, c, h]), ink: dark ? DARK_INK : "#fff" };
}

/** The tier colour, darkened just enough to stand as large text (3:1) on the light page. */
function onLight(lch: [number, number, number]) {
  let [l, c, h] = lch;
  for (let i = 0; i < 80 && ratio(luminance([l, c, h]), HAZE_Y) < 3.2; i++) {
    l -= 0.005;
    c *= 0.99; // ease chroma off as it darkens, so it doesn't turn muddy
  }
  return oklch([l, c, h]);
}

/**
 * A tier's colour; `chip` and `ink`, the background and text for anything with words on the colour;
 * and `onLight`, the colour for tier numerals and lines on the light theme's pale page.
 */
export const tierBand = (tier: number | null) => {
  const lch = tierLch(tier ?? 1);
  const { chip: chipColor, ink } = chip(lch);
  return { color: oklch(lch), chip: chipColor, ink, onLight: onLight(lch) };
};

/** How far a star's row bar reaches: its tier over the top tier, so the top tier fills the row. */
export const barLength = (tier: number | null) => (tier == null ? 0 : Math.min(1, Math.max(0, tier / topTier)));

/** A star's difficulty (--d, sizes tier numerals), row bar length (--t) and tier colours (--tc, --tchip, --tink, --tc-light). */
export const tierStyle = (tier: number | null) => {
  const band = tierBand(tier);
  return {
    "--d": difficulty(tier).toFixed(4),
    "--t": barLength(tier).toFixed(4),
    "--tc": band.color,
    "--tchip": band.chip,
    "--tink": band.ink,
    "--tc-light": band.onLight,
  } as CSSProperties;
};

/** The row bars' gradient: through every tier's colour, each at its tier's place along the row. */
function gradient(top: number) {
  const stops: string[] = [];
  for (let t = 1; t <= top; t++) stops.push(`${tierBand(t).color} ${(((t - 0.5) / top) * 100).toFixed(2)}%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

function applyTop() {
  const root = document.documentElement.style;
  root.setProperty("--tier-gradient", gradient(topTier));
}
applyTop();

/** Call with the loaded list's top tier, so row bars and numerals scale to it. */
export function setTopTier(top: number) {
  if (!Number.isInteger(top) || top < 1 || top === topTier) return;
  topTier = top;
  applyTop();
}

/** A leaderboard row's share of the leader's points, for the bar behind it. */
export const shareStyle = (points: number, top = 0) => ({ "--d": top > 0 ? (points / top).toFixed(4) : "0" }) as CSSProperties;

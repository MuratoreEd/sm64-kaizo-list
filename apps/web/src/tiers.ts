import type { CSSProperties } from "react";

/** Tier of the hardest star on the list; bars are measured against it. */
const TOP_TIER = 11.5;

/**
 * Difficulty relative to the top tier. A tier n star is about as hard as two tier n−2 stars in a row,
 * so difficulty doubles every 2 tiers: 1 at tier 11.5, ½ at 9.5, ¼ at 7.5, ⅛ at 5.5.
 */
export const difficulty = (tier: number | null) => (tier == null ? 0 : Math.min(1, 2 ** ((tier - TOP_TIER) / 2)));

/** The Kaizo 64 Archive's colour for each tier band (a tier rounds to its band at .5), and text colour on it. */
const TIER_BANDS: { from: number; color: string; ink: string }[] = [
  { from: 11.5, color: "#00c8e8", ink: "#00242b" }, // t12: ours, past the archive's top (blue); the next hue on its wheel
  { from: 10.5, color: "#3737fa", ink: "#fff" },
  { from: 9.5, color: "#c8a2c8", ink: "#1b1033" },
  { from: 8.5, color: "#a020ff", ink: "#fff" },
  { from: 7.5, color: "#e000e0", ink: "#fff" },
  { from: 6.5, color: "#c02040", ink: "#fff" },
  { from: 5.5, color: "#ff2a1a", ink: "#fff" },
  { from: 4.5, color: "#ff9900", ink: "#2a1600" },
  { from: 3.5, color: "#cfcf00", ink: "#222200" },
  { from: -Infinity, color: "#00cf00", ink: "#002200" },
];
export const tierBand = (tier: number | null) => TIER_BANDS.find((b) => (tier ?? 0) >= b.from)!;

/** Blocks on the tier meter: tiers 1 to 12. */
export const METER_BLOCKS = 12;

/** A star's whole tier: tier n runs from n−0.5 up to n+0.49, so 9.5 is a t10 and 11.5 a t12. */
export const wholeTier = (tier: number) => Math.floor(tier + 0.5);

/** How much of the tier meter is lit: one block per whole tier. */
export const meterFill = (tier: number | null) => (tier == null ? 0 : Math.min(1, Math.max(0, wholeTier(tier) / METER_BLOCKS)));

/** A star's difficulty (--d, sizes the rank numeral), meter fill (--t) and tier colours (--tc, --tink). */
export const tierStyle = (tier: number | null) => {
  const band = tierBand(tier);
  return { "--d": difficulty(tier).toFixed(4), "--t": meterFill(tier).toFixed(4), "--tc": band.color, "--tink": band.ink } as CSSProperties;
};

/** A leaderboard row's share of the leader's points, for the bar behind it. */
export const shareStyle = (points: number, top = 0) => ({ "--d": top > 0 ? (points / top).toFixed(4) : "0" }) as CSSProperties;

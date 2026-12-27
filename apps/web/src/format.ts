import { tierLabel, tierShort, type HackSummary } from "@kaizo/shared";

/** Compact: "6−", "6", "6+" (low, mid, high third of tier 6). */
export const formatTier = (tier: number | null) => (tier == null ? "—" : tierShort(tier));
/** In words: "Low 6", "Mid 6", "High 6". */
export const tierName = (tier: number | null) => (tier == null ? "—" : tierLabel(tier));
/** A sheet rating as the sheet writes it: 6.35, 7.5. */
export const formatRating = (rating: number | null) => (rating == null ? "—" : String(Math.round(rating * 100) / 100));
/** "1st", "2nd", "11th". */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
/** "1 star", "2 stars". */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const formatHacks = (hacks: HackSummary[]) => hacks.map((h) => h.abbreviation).join(" / ") || "—";
export const starTitle = (s: { stage: string; name: string }) => `${s.stage} – ${s.name}`;

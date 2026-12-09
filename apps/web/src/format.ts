import type { HackSummary } from "@kaizo/shared";

export const formatTier = (tier: number | null) => (tier == null ? "—" : String(tier));
/** "1 star", "2 stars". */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const formatHacks = (hacks: HackSummary[]) => hacks.map((h) => h.abbreviation).join(" / ") || "—";
export const starTitle = (s: { stage: string; name: string }) => `${s.stage} – ${s.name}`;

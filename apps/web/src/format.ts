import type { HackSummary } from "@kaizo/shared";

export const formatTier = (tier: number | null) => (tier == null ? "—" : tier.toFixed(2));
export const formatHacks = (hacks: HackSummary[]) => hacks.map((h) => h.abbreviation).join(" / ") || "—";
export const starTitle = (s: { stage: string; name: string }) => `${s.stage} – ${s.name}`;

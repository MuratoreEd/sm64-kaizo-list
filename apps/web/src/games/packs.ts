import { GAMES, wholeTier, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useFeature } from "../features";
import { formatTier } from "../format";

/** Every published pack. Fails quietly while the API is older than the site, during a deploy. */
export function usePacks() {
  const enabled = useFeature("games");
  return useQuery({ queryKey: ["games", "packs"], queryFn: api.games.packs, enabled, retry: false });
}

/** A pack's stars in its author's order, without any the loaded list doesn't have. */
export function packStars(ids: number[], list: StarSummary[]): StarSummary[] {
  const byId = new Map(list.map((s) => [s.id, s]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export const hardest = (stars: StarSummary[]) => (stars.length ? stars.reduce((a, b) => (b.tier > a.tier ? b : a)) : null);

/** "T 2− to 5+", or one tier when they're all the same. */
export function tierSpan(stars: StarSummary[]): string {
  const tiers = stars.map((s) => s.tier);
  const [lo, hi] = [Math.min(...tiers), Math.max(...tiers)];
  return lo === hi ? `Tier ${formatTier(lo)}` : `Tiers ${formatTier(lo)} to ${formatTier(hi)}`;
}

export const forNewcomers = (stars: StarSummary[]) => stars.length > 0 && stars.every((s) => wholeTier(s.tier) <= GAMES.packs.newcomerTier);

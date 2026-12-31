import type { Bounty } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useFeature } from "../features";

/** The bounty board. Fails quietly while the API is older than the site, during a deploy. */
export function useBounties() {
  const enabled = useFeature("games");
  return useQuery({ queryKey: ["games", "bounties"], queryFn: api.games.bounties, enabled, retry: false });
}

/** The open bounty on a star, if any. */
export function useBounty(starId: number): Bounty | undefined {
  const games = useFeature("games");
  const { data } = useBounties();
  return games ? data?.open.find((b) => b.star.id === starId && Date.parse(b.endsAt) > Date.now()) : undefined;
}

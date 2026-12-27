import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useAuth } from "./auth";
import type { Clear } from "./TierVote";

/** Your player page's data (disabled when you're logged out or not on the list yet). */
export function useMyPlayer() {
  const slug = useAuth().me?.player?.slug;
  return useQuery({ queryKey: ["player", slug], queryFn: () => api.player(slug!), enabled: !!slug });
}

/** Your cleared stars: undefined while loading, none when you're not on the list yet. */
export function useMyClears(): Clear[] | undefined {
  const { me } = useAuth();
  const query = useMyPlayer();
  if (!me?.player) return [];
  return query.data?.records.map((r) => r.star);
}

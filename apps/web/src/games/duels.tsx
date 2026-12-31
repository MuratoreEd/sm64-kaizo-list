import { duelWord, GAMES, tierLabel, type DuelPlayer, type DuelSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useAuth } from "../auth";
import { useFeature } from "../features";

/** Your duels and everyone's latest. Fails quietly while the API is older than the site, during a deploy. */
export function useDuels() {
  const { me } = useAuth();
  const enabled = useFeature("games");
  return useQuery({ queryKey: ["games", "duels", me?.id], queryFn: api.games.duels, enabled, retry: false });
}

/** How many duels wait for you, for the mark on the Games tab. */
export function useDuelTurns(): number {
  const { me } = useAuth();
  const games = useFeature("games");
  const { data } = useQuery({
    queryKey: ["games", "duel-turns", me?.id],
    queryFn: api.games.duelTurns,
    enabled: !!me?.player && games,
    retry: false,
    refetchInterval: 5 * 60_000,
  });
  return data?.count ?? 0;
}

export const rangeText = (d: Pick<DuelSummary, "tierMin" | "tierMax">) => `${tierLabel(d.tierMin)} to ${tierLabel(d.tierMax)}`;

/** The word of the game, with the letters someone has taken filled in. */
export function Letters({ player, letters }: { player: DuelPlayer; letters: number }) {
  const taken = duelWord(player.misses, letters);
  return (
    <span className="duel-letters" role="img" aria-label={taken ? `Letters taken: ${[...taken].join(" ")}` : "No letters taken"}>
      {[...GAMES.duels.word.slice(0, letters)].map((l, i) => (
        <span key={i} className={i < taken.length ? "taken" : undefined}>
          {l}
        </span>
      ))}
    </span>
  );
}

/** Where a duel stands, from your side when it's yours. */
export function duelState(d: DuelSummary): string {
  if (d.status === "challenged") return d.turn === "answer" ? "Waiting for your answer" : "Waiting for an answer";
  if (d.status === "declined") return "Called off";
  if (d.status === "expired") return "Not answered in time";
  if (d.status === "done") return d.winner ? `${d[d.winner].displayName} won` : "A draw";
  if (d.turn === "pick") return "Your turn to pick";
  if (d.turn === "play") return "Clear your star";
  return d.playBy ? `Round ${d.round}` : `Round ${d.round}, picking stars`;
}

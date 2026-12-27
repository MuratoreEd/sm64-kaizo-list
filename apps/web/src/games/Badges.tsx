import type { Badge, BadgeKey } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useFeature } from "../features";

const NAME: Record<BadgeKey, string> = { "season-1": "1st place", "season-2": "2nd place", "season-3": "3rd place", "season-100": "100 points" };
const label = (b: Badge) => `${NAME[b.key] ?? b.key}, ${b.season} season`;

/** A player's badges, or nothing without any. */
export function Badges({ playerId }: { playerId: number }) {
  const games = useFeature("games");
  const { data } = useQuery({ queryKey: ["games", "badges", playerId], queryFn: () => api.games.badges(playerId), enabled: games, retry: false });
  if (!games || !data?.length) return null;
  return (
    <ul className="plain row player-badges" aria-label="Badges">
      {data.map((b) => (
        <li key={`${b.key}|${b.season}`} className="chip">
          {label(b)}
        </li>
      ))}
    </ul>
  );
}

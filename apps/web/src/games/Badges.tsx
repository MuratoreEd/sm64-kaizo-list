import { collectionBadges, type Badge, type BadgeKey, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useFeature } from "../features";
import { monthName } from "./monthly";

const NAME: Record<BadgeKey, string> = { "season-1": "1st place", "season-2": "2nd place", "season-3": "3rd place", "season-100": "100 points", "first-steps": "First Steps", bowser: "Beat Bowser", bingo: "Full bingo card" };
const label = (b: Badge) => b.key === "first-steps" ? NAME[b.key] : b.key === "bowser" || b.key === "bingo" ? `${NAME[b.key]}, ${monthName(b.season)}` : `${NAME[b.key] ?? b.key}, ${b.season} season`;

/** A player's badges, or nothing without any. The ones for the alphabet and the stairs come from their clears. */
export function Badges({ playerId, clears }: { playerId: number; clears: Pick<StarSummary, "stage" | "name" | "tier">[] }) {
  const games = useFeature("games");
  const { data } = useQuery({ queryKey: ["games", "badges", playerId], queryFn: () => api.games.badges(playerId), enabled: games, retry: false });
  const collected = collectionBadges(clears);
  if (!games || !(data?.length || collected.alphabet || collected.stairs)) return null;
  return (
    <ul className="plain row player-badges" aria-label="Badges">
      {collected.alphabet && <li className="chip">Whole alphabet</li>}
      {collected.stairs && <li className="chip">{collected.stairs} steps of the stairs</li>}
      {data?.map((b) => (
        <li key={`${b.key}|${b.season}`} className="chip">
          {label(b)}
        </li>
      ))}
    </ul>
  );
}

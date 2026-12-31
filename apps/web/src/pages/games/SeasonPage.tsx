import { addDays, GAMES, type RewardKind, type SeasonEntry } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { PlayerLink } from "../../games/PlayerLink";
import { api } from "../../api";
import { useAuth } from "../../auth";
import { QueryView } from "../../components";
import { formatDay } from "../../games/events";
import { shareStyle } from "../../tiers";

const SOURCE: Partial<Record<RewardKind, string>> = { daily: "daily stars", weekly: "weekly stars", guess: "Guess the Tier", bounty: "bounties", boss: "Bowser", bingo: "bingo", duel: "duels" };
const sources = (e: SeasonEntry) =>
  Object.entries(e.sources)
    .sort((a, b) => b[1] - a[1])
    .map(([kind, points]) => `${SOURCE[kind as RewardKind] ?? kind} ${points}`)
    .join(", ");

export function SeasonPage() {
  const [params, setParams] = useSearchParams();
  const picked = params.get("season") ?? undefined;
  const query = useQuery({ queryKey: ["games", "season", picked ?? "now"], queryFn: () => api.games.season(picked) });
  const { me } = useAuth();
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Season board</h1>
      <QueryView query={query}>
        {(board) => (
          <>
            <p className="row">
              {board.seasons.length > 1 ? (
                <label className="row">
                  Season
                  <select value={board.season} onChange={(e) => setParams(e.target.value === board.seasons[0] ? {} : { season: e.target.value })}>
                    {board.seasons.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <strong>{board.season}</strong>
              )}
              <span className="muted">
                {formatDay(board.from)} to {formatDay(addDays(board.until, -1))}
              </span>
            </p>
            <p>
              Points come from the <Link to="/games/star">daily and weekly stars</Link>, <Link to="/games/bowser">Bowser</Link>,{" "}
              <Link to="/games/bingo">bingo</Link> and most other games, and everyone starts again at zero each season. The top 3 and
              everyone with {GAMES.seasonBadgePoints} points get a badge.
            </p>
            {board.entries.length === 0 ? (
              <p className="muted">{board.season === board.seasons[0] ? "Nobody has points yet this season." : "Nobody got points this season."}</p>
            ) : (
              <table className="list board">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>Player</th>
                    <th className="num">Points</th>
                    <th className="hide-narrow">From</th>
                  </tr>
                </thead>
                <tbody>
                  {board.entries.map((e) => (
                    <tr key={e.player.id} className={e.player.id === me?.player?.id ? "me" : undefined} style={shareStyle(e.points, board.entries[0]!.points)}>
                      <td className="num rank">{e.rank}</td>
                      <td>
                        <PlayerLink player={e.player} />
                      </td>
                      <td className="num pts">{e.points}</td>
                      <td className="hide-narrow muted">{sources(e)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </QueryView>
    </>
  );
}

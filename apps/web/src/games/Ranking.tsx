import type { PlayerSummary } from "@kaizo/shared";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth";
import { QueryView } from "../components";
import { shareStyle } from "../tiers";

const FIRST = 25;

interface Entry {
  rank: number;
  player: Pick<PlayerSummary, "id" | "slug" | "displayName">;
}

/** A game's ranking of all players: the top ones and you, and the rest on request. */
export function Ranking<E extends Entry>({
  query,
  score,
  detail,
  outOf,
}: {
  query: UseQueryResult<E[]>;
  /** The number it's ranked by. */
  score: { label: string; of: (e: E) => number };
  /** The number that breaks ties. */
  detail: { label: string; of: (e: E) => string };
  /** The best possible score, which fills the row's bar. */
  outOf: number;
}) {
  const { me } = useAuth();
  const [all, setAll] = useState(false);
  return (
    <section>
      <h2>All players</h2>
      <QueryView query={query}>
        {(entries) =>
          entries.length === 0 ? (
            <p className="muted">No clears yet.</p>
          ) : (
            <>
              <table className="list board">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>Player</th>
                    <th className="num">{score.label}</th>
                    <th className="num">{detail.label}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries
                    .filter((e, i) => all || i < FIRST || e.player.id === me?.player?.id)
                    .map((e) => (
                      <tr key={e.player.id} className={e.player.id === me?.player?.id ? "me" : undefined} style={shareStyle(score.of(e), outOf)}>
                        <td className="num rank">{e.rank}</td>
                        <td>
                          <Link to={`/players/${e.player.slug}`}>{e.player.displayName}</Link>
                        </td>
                        <td className="num pts">{score.of(e)}</td>
                        <td className="num">{detail.of(e)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!all && entries.length > FIRST && (
                <p>
                  <button className="link-button" onClick={() => setAll(true)}>
                    Show all {entries.length} players
                  </button>
                </p>
              )}
            </>
          )
        }
      </QueryView>
    </section>
  );
}

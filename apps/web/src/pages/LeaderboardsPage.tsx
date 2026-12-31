import { formatPoints, POINTS, starValue, TIER_STEPS, tierFromRating } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { PlayerLink } from "../games/PlayerLink";
import { api } from "../api";
import { useAuth } from "../auth";
import { QueryView } from "../components";
import { formatTier, tierName } from "../format";
import { shareStyle, tierStyle } from "../tiers";
import { heroStyle } from "../headers";

export function LeaderboardsPage() {
  const query = useQuery({ queryKey: ["leaderboard"], queryFn: api.leaderboard });
  const [search, setSearch] = useState("");
  const { me } = useAuth();
  const header = useQuery({ queryKey: ["site-headers"], queryFn: api.siteHeaders }).data?.leaderboard;

  return (
    <>
      <header className={header ? "hero hero-board has-image" : "hero hero-board"} style={heroStyle(header)}>
      <h1>Leaderboard</h1>
      </header>
      <input className="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a player…" />
      <QueryView query={query}>
        {(entries) => {
          const shown = search.trim()
            ? entries.filter((e) => e.player.displayName.toLowerCase().includes(search.trim().toLowerCase()))
            : entries;
          return shown.length === 0 ? (
            <p className="muted">{entries.length ? "No players match." : "No clears yet."}</p>
          ) : (
            <table className="list board">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Player</th>
                  <th className="num">Points</th>
                  <th className="num">Clears</th>
                  <th className="hide-narrow">Hardest clear</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.player.id} className={e.player.id === me?.player?.id ? "me" : undefined} style={shareStyle(e.points, entries[0]?.points)}>
                    <td className="num rank">{e.rank}</td>
                    <td>
                      <PlayerLink player={e.player} />
                      {e.player.country && <span className="muted"> ({e.player.country})</span>}
                    </td>
                    <td className="num pts">{formatPoints(e.points)}</td>
                    <td className="num">{e.clears}</td>
                    <td className="hack hide-narrow">
                      <Link to={`/stars/${e.hardest.slug}`}>
                        <span className="tier-num" style={tierStyle(e.hardest.tier)} title={tierName(e.hardest.tier)}>
                          {formatTier(e.hardest.tier)}
                        </span>{" "}
                        {e.hardest.stage} – {e.hardest.name}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }}
      </QueryView>
      <HowPointsWork />
    </>
  );
}

function HowPointsWork() {
  return (
    <details className="card how-points">
      <summary>How points work</summary>
      <p>
        Every star is worth points by its tier: {formatPoints(POINTS.base)} for Mid 1, and {POINTS.perTier}× more for each whole tier up, so about
        2.4× every two tiers. Each third (low, mid, high) is about {(POINTS.perTier ** (1 / TIER_STEPS)).toFixed(2)}× the one below. Stars in the same
        third are worth the same.
      </p>
      <p>
        A player’s score takes their clears from the most valuable down. The first counts in full, the next {POINTS.decay}× as much, the next{" "}
        {POINTS.decay}² and so on. Your hardest clears decide most of your score; every other clear still adds a little.
      </p>
      <p>Points follow the tiers: when votes move a star up or down, everyone who cleared it gains or loses points with it.</p>
      <table className="list compact">
        <thead>
          <tr>
            <th className="num">Tier</th>
            <th className="num">Points</th>
          </tr>
        </thead>
        <tbody>
          {[1, 2, 3, 4, 6, 8, 10, 12].map((t) => tierFromRating(t)).map((t) => (
            <tr key={t} style={tierStyle(t)}>
              <td className="num">
                <span className="tier-num" title={tierName(t)}>
                  {formatTier(t)}
                </span>
              </td>
              <td className="num">{formatPoints(starValue(t))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

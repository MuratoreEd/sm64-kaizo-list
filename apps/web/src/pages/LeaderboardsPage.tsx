import { formatPoints, LIST_SECTIONS, POINTS, pointsAtPosition, sectionRange } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { QueryView } from "../components";
import { shareStyle } from "../tiers";
import { heroStyle } from "../headers";

const BOARDS = [{ key: "all", label: "Overall", range: "" }, ...LIST_SECTIONS.map((s) => ({ key: s.key, label: s.label.replace(" List", ""), range: sectionRange(s) }))];

export function LeaderboardsPage() {
  const [params, setParams] = useSearchParams();
  const board = BOARDS.find((b) => b.key === params.get("list")) ?? BOARDS[0]!;
  const query = useQuery({ queryKey: ["leaderboard", board.key], queryFn: () => api.leaderboard(board.key) });
  const [search, setSearch] = useState("");
  const { me } = useAuth();
  const header = useQuery({ queryKey: ["site-headers"], queryFn: api.siteHeaders }).data?.leaderboard;

  return (
    <>
      <header className={header ? "hero hero-board has-image" : "hero hero-board"} style={heroStyle(header)}>
      <h1>Leaderboard</h1>
      <div className="tabs">
        {BOARDS.map((b) => (
          <button key={b.key} className={b.key === board.key ? "tab active" : "tab"} onClick={() => setParams(b.key === "all" ? {} : { list: b.key })}>
            {b.label} {b.range && <span className="muted">{b.range}</span>}
          </button>
        ))}
      </div>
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
                  <th className="check" title="Linked an account and submitted clears here">On site</th>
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
                      <Link to={`/players/${e.player.slug}`}>{e.player.displayName}</Link>
                      {e.player.country && <span className="muted"> ({e.player.country})</span>}
                    </td>
                    <td className="check">
                      {e.active && (
                        <span className="checkmark" title="Linked an account and submitted clears here" aria-label="Linked and submitting">
                          ✓
                        </span>
                      )}
                    </td>
                    <td className="num pts">{formatPoints(e.points)}</td>
                    <td className="num">{e.clears}</td>
                    <td className="hack hide-narrow">
                      <Link to={`/stars/${e.hardest.slug}`}>
                        #{e.hardest.position} {e.hardest.stage} – {e.hardest.name}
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
        Every star is worth points based on its position on the list: {POINTS.first} for #1, {POINTS.second} for #2, falling
        quickly near the top and more slowly further down, to {POINTS.refPoints} at #{POINTS.refPosition}. Stars with the same
        tier share the average of their positions’ points, since their order among themselves is arbitrary. A player’s score is
        the sum of the points of every star they’ve cleared.
      </p>
      <p>Points follow the list: when a star moves up or down, everyone who cleared it gains or loses points with it.</p>
      <table className="list compact">
        <tbody>
          {[1, 2, 5, 10, 25, 50, 100, 120, 200, 240, 300, 360].map((n) => (
            <tr key={n}>
              <td className="num">#{n}</td>
              <td className="num">{formatPoints(pointsAtPosition(n))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small-inline">(Before tie averaging.)</p>
    </details>
  );
}

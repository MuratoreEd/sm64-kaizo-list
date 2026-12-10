import { formatPoints, POINTS, type PlayerDetail } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { useIsMod } from "../auth";
import { QueryView } from "../components";
import { formatTier, starTitle } from "../format";
import { HistoryList } from "../mod/HistoryList";
import { PlayerEditPanel } from "../mod/PlayerEditPanel";
import { tierStyle } from "../tiers";

/** How many of a player's hardest clears the showcase at the top of their page holds. */
const TOP_COUNT = 20;

export function PlayerPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["player", slug], queryFn: () => api.player(slug) });
  return <QueryView query={query}>{(player) => <Player key={player.id} player={player} />}</QueryView>;
}

function Player({ player }: { player: PlayerDetail }) {
  const isMod = useIsMod();
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  return (
    <>
      <h1>
        {player.displayName}
        {player.country && <span className="muted"> ({player.country})</span>}
      </h1>
      {player.ban && (
        <p className="ban-note">
          <strong>Banned</strong> on {player.ban.at.slice(0, 10)}
          {player.ban.by && <> by {player.ban.by.displayName}</>}
          {player.ban.reason && <>: “{player.ban.reason}”</>}. Only mods can see this page; their clears are hidden everywhere else.
        </p>
      )}
      {player.rank !== null && (
        <p className="player-score">
          <Link to="/leaderboards">#{player.rank}</Link> on the leaderboard · <strong>{formatPoints(player.points)}</strong> points
        </p>
      )}
      {player.aliases.length > 0 && <p className="muted">Also known as {player.aliases.join(", ")}</p>}

      {isMod && (
        <div className="row mod-bar">
          <span className="badge">mod</span>
          <button className="secondary" onClick={() => setEditing((v) => !v)}>
            {editing ? "Done editing" : "Edit player"}
          </button>
          <button className="secondary" onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? "Hide history" : "History"}
          </button>
        </div>
      )}
      {isMod && editing && <PlayerEditPanel key={`${player.displayName}|${player.country}`} player={player} />}
      {isMod && showHistory && (
        <section className="card">
          <h2>History</h2>
          <HistoryList filter={{ player: String(player.id) }} />
        </section>
      )}

      {player.records.length > 0 && <TopStars records={player.records.slice(0, TOP_COUNT)} />}

      <h2>Completions ({player.records.length})</h2>
      {player.records.length > 0 && (
        <>
          <p className="muted small-inline">
            Hardest first. Each clear counts {POINTS.decay}× as much as the one above it, so the hardest clears make most of the score.
          </p>
          <table className="list player-clears">
            <thead>
              <tr>
                <th className="num">Tier</th>
                <th>Star</th>
                <th className="num hide-narrow">Points</th>
                <th className="num">Counts for</th>
              </tr>
            </thead>
            <tbody>
              {player.records.map((r) => (
                <tr key={r.id} style={tierStyle(r.star.tier)}>
                  <td className="num">
                    <span className="tier-num">{formatTier(r.star.tier)}</span>
                  </td>
                  <td>
                    <Link to={`/stars/${r.star.slug}`}>{starTitle(r.star)}</Link>
                    {r.videoUrl && (
                      <>
                        {" "}
                        · <a href={r.videoUrl}>video</a>
                      </>
                    )}
                  </td>
                  <td className="num muted hide-narrow">{r.star.points === null ? "—" : formatPoints(r.star.points)}</td>
                  <td className="num">{formatPoints(r.counted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

/**
 * The player's hardest clears as cards, ranked: their top TOP_COUNT, or all of them if they have fewer.
 */
function TopStars({ records }: { records: PlayerDetail["records"] }) {
  return (
    <section>
      <h2>Top {records.length}</h2>
      <ol className="top-stars">
        {records.map((r, i) => (
          <li key={r.id} style={tierStyle(r.star.tier)}>
            <span className="top-rank">{i + 1}</span>
            <span className="tier-num">{formatTier(r.star.tier)}</span>
            <Link to={`/stars/${r.star.slug}`} className="top-title" title={starTitle(r.star)}>
              <span className="top-stage">{r.star.stage}</span>
              <span>{r.star.name}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

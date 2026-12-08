import { formatPoints, LIST_SECTIONS, type PlayerDetail } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { useIsMod } from "../auth";
import { QueryView } from "../components";
import { formatTier, starTitle } from "../format";
import { HistoryList } from "../mod/HistoryList";
import { PlayerEditPanel } from "../mod/PlayerEditPanel";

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

      <h2>Completions ({player.records.length})</h2>
      {LIST_SECTIONS.map((section) => {
        const recs = player.records.filter((r) => r.star.position >= section.from && r.star.position <= section.to);
        if (recs.length === 0) return null;
        return (
          <section key={section.key}>
            <h3>
              {section.label} <span className="muted">({recs.length})</span>
            </h3>
            <table className="list">
              <tbody>
                {recs.map((r) => (
                  <tr key={r.id}>
                    <td className="num">#{r.star.position}</td>
                    <td>
                      <Link to={`/stars/${r.star.slug}`}>{starTitle(r.star)}</Link>
                      {r.videoUrl && (
                        <>
                          {" "}
                          · <a href={r.videoUrl}>video</a>
                        </>
                      )}
                    </td>
                    <td className="num">{formatTier(r.star.tier)}</td>
                    <td className="num muted">{r.star.points === null ? "—" : formatPoints(r.star.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}

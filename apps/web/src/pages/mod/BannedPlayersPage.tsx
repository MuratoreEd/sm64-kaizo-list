import type { BannedPlayer } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { useEdit } from "../../mod/useEdit";

export function BannedPlayersPage() {
  return (
    <RequireRole role="mod">
      <Banned />
    </RequireRole>
  );
}

function Banned() {
  const query = useQuery({ queryKey: ["banned-players"], queryFn: api.mod.bannedPlayers });
  return (
    <>
      <h1>Banned players</h1>
      <p className="muted">
        Their clears are hidden from star pages, leaderboards and activity, and they can’t submit. To ban someone, open their player page
        and use Edit player.
      </p>
      <QueryView query={query}>
        {(players) =>
          players.length === 0 ? (
            <p className="muted">Nobody is banned.</p>
          ) : (
            <ul className="plain stack">
              {players.map((p) => (
                <Row key={p.id} player={p} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}

function Row({ player }: { player: BannedPlayer }) {
  const unban = useEdit(() => api.mod.unbanPlayer(player.id));
  return (
    <li className="card row spread">
      <span>
        <Link to={`/players/${player.slug}`}>
          <strong>{player.displayName}</strong>
        </Link>
        <span className="muted">
          {" "}
          · {player.clears} hidden clear{player.clears === 1 ? "" : "s"} · banned {player.ban.at.slice(0, 10)}
          {player.ban.by && <> by {player.ban.by.displayName}</>}
        </span>
        {player.ban.reason && <p className="note">“{player.ban.reason}”</p>}
      </span>
      <span className="row">
        {unban.error && <span className="error">{unban.error.message}</span>}
        <button className="secondary" disabled={unban.isPending} onClick={() => unban.mutate(undefined)}>
          Unban
        </button>
      </span>
    </li>
  );
}

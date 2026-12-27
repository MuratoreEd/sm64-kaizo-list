import { tierLabel, type RewardEntry, type RewardKind } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api";
import { QueryView } from "../components";
import { plural } from "../format";
import { useMyGames } from "./events";

const WHAT: Record<RewardKind, string> = { clear: "Clear", vote: "Tier vote", daily: "Daily star", weekly: "Weekly star", letter: "New letter", stairs: "New step", mod: "From the mods" };
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** The account page's Coins tab: your balance and every reward in plain words. */
export function CoinHistory() {
  const mine = useMyGames();
  const query = useQuery({ queryKey: ["games", "rewards"], queryFn: api.games.rewards });
  return (
    <section className="card">
      <h2>{mine.data ? plural(mine.data.coins, "coin") : "Coins"}</h2>
      <p className="muted">
        You get coins for dated clears, for your first tier vote on a star, for the <Link to="/games/star">daily and weekly stars</Link>, and for new
        letters in the <Link to="/games/alphabet">alphabet</Link> and new steps on the <Link to="/games/stairs">stairs</Link>. There’s nothing to spend them on
        yet.
      </p>
      <QueryView query={query}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">No coins yet.</p>
          ) : (
            <ul className="plain history">
              {rows.map((r) => (
                <Reward key={r.id} reward={r} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </section>
  );
}

function Reward({ reward: r }: { reward: RewardEntry }) {
  return (
    <li className={r.revoked ? "reverted" : undefined}>
      <div className="row spread reward-line">
        <span>
          {WHAT[r.kind] ?? r.kind}
          {r.note?.letter && ` ${r.note.letter}`}
          {r.note?.step && ` ${tierLabel(r.note.step)}`}
          {r.note?.star && (
            <>
              : <Link to={`/stars/${r.note.slug}`}>{r.note.star}</Link>
            </>
          )}
          {r.note?.reason && `: ${r.note.reason}`}
        </span>
        <strong className="reward-coins">{signed(r.coins)}</strong>
      </div>
      <div className="muted small-inline">
        {r.createdAt.slice(0, 10)}
        {r.points > 0 && ` · ${plural(r.points, "season point")}`}
        {r.revoked && " · taken back: the clear was removed or changed"}
      </div>
    </li>
  );
}

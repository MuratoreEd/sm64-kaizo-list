import { tierLabel, type FirstStep, type RewardEntry, type RewardKind, type ShopItem } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api";
import { QueryView } from "../components";
import { plural } from "../format";
import { formatDay, useMyGames } from "./events";
import { monthName } from "./monthly";

const WHAT: Record<RewardKind, string> = {
  clear: "Clear",
  vote: "Tier vote",
  daily: "Daily star",
  weekly: "Weekly star",
  letter: "New letter",
  stairs: "New step",
  pack: "Finished a pack",
  author: "Someone finished your pack",
  guess: "Guess the Tier",
  stake: "Put on a bounty",
  refund: "Bounty refunded",
  bounty: "Bounty won",
  steps: "First Steps",
  boss: "Bowser",
  bingo: "Bingo",
  duel: "Duel",
  shop: "Bought",
  mod: "From the mods",
};
const ITEM: Record<ShopItem, string> = { "cap-wing": "Wing cap", "cap-metal": "Metal cap", "cap-vanish": "Vanish cap", title: "a title", backdrop: "a backdrop" };
const STEP: Record<FirstStep | "finish", string> = {
  setup: "set up",
  watch: "watched a clear",
  one: "first starter star",
  three: "three starter stars",
  six: "six starter stars",
  listed: "on the list",
  voted: "first tier vote",
  finish: "finished",
};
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
        letters in the <Link to="/games/alphabet">alphabet</Link> and new steps on the <Link to="/games/stairs">stairs</Link>. Featured{" "}
        <Link to="/games/packs">star packs</Link> and <Link to="/games/guess">Guess the Tier</Link> pay too, and so does{" "}
        <Link to="/games/first-steps">First Steps</Link> if you’re new. <Link to="/games/bowser">Bowser</Link>, <Link to="/games/bingo">bingo</Link> and{" "}
        <Link to="/games/duels">duels</Link> pay as well. Spend them in the <Link to="/games/shop">coin shop</Link>, or put them on a star as a{" "}
        <Link to="/games/bounties">bounty</Link>.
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
          {r.note?.pack && (
            <>
              : <Link to={`/games/packs/${r.note.packSlug}`}>{r.note.pack}</Link>
            </>
          )}
          {r.note?.day && `, ${formatDay(r.note.day)}: ${r.note.score} points`}
          {r.note?.firstStep && `: ${STEP[r.note.firstStep] ?? r.note.firstStep}`}
          {r.note?.month && `, ${monthName(r.note.month)}${r.note.level ? `, ${r.note.level} card` : ""}`}
          {r.note?.duel && (
            <>
              {" "}
              with <Link to={`/games/duels/${r.note.duel}`}>{r.note.opponent}</Link>
            </>
          )}
          {r.note?.item && `: ${ITEM[r.note.item] ?? r.note.item}`}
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

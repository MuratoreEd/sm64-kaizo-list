import { GAMES, type Bounty, type BountyBoard, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api";
import { rememberReturnPath, useAuth } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, plural, starTitle, tierName } from "../../format";
import { useBounties } from "../../games/bounties";
import { Countdown, formatDay, useMyGames } from "../../games/events";
import { useEdit } from "../../mod/useEdit";
import { StarChooser } from "../../StarChooser";
import { tierStyle } from "../../tiers";
import { useMyClears } from "../../useMyClears";

export function BountiesPage() {
  const query = useBounties();
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Bounties</h1>
      <p className="event-intro">
        The first player to clear one of these stars gets its coins, plus season points. Your clear has to be new, so submit it with its date. If you’ve
        cleared the star before, or put coins on it yourself, you can’t win it.
      </p>
      <QueryView query={query}>
        {(board) => (
          <>
            <section>
              <h2>{board.open.length ? `${board.open.length} open` : "None open"}</h2>
              {board.open.length > 0 ? <Open bounties={board.open} /> : <p className="muted">The site puts up new ones on Mondays.</p>}
            </section>
            <AddCoins board={board} />
            {board.claims.length > 0 && <Claims claims={board.claims} />}
          </>
        )}
      </QueryView>
    </>
  );
}

function Open({ bounties }: { bounties: Bounty[] }) {
  const { me } = useAuth();
  const cleared = new Set(useMyClears()?.map((s) => s.id));
  return (
    <ul className="plain bounty-list">
      {bounties.map((b) => (
        <li key={b.id} style={tierStyle(b.star.tier)}>
          <span className="bounty-pot">
            <strong>{b.pot}</strong> coins
          </span>
          <span className="bounty-star">
            <span className="tier-num" title={tierName(b.star.tier)}>
              {formatTier(b.star.tier)}
            </span>{" "}
            <Link to={`/stars/${b.star.slug}`}>{starTitle(b.star)}</Link>
          </span>
          <span className="muted bounty-from">
            From <From bounty={b} /> · <Countdown event={b} />
          </span>
          <span className="bounty-action">
            {cleared.has(b.star.id) ? (
              <span className="muted">You’ve cleared it</span>
            ) : me?.player && b.stakes.some((s) => s.player.slug === me.player!.slug) ? (
              <span className="muted">You put coins on it</span>
            ) : (
              me && (
                <Link to={`/submit?star=${b.star.slug}`} aria-label={`Submit your clear of ${starTitle(b.star)}`}>
                  Submit
                </Link>
              )
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "the site and Ann (30)" */
function From({ bounty: b }: { bounty: Bounty }) {
  return (
    <>
      {b.sitePot > 0 && "the site"}
      {b.stakes.map((s, i) => (
        <span key={i}>
          {(i > 0 || b.sitePot > 0) && ", "}
          {s.player.slug ? <Link to={`/players/${s.player.slug}`}>{s.player.displayName}</Link> : s.player.displayName} ({s.coins})
        </span>
      ))}
    </>
  );
}

function AddCoins({ board }: { board: BountyBoard }) {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  return (
    <section>
      <h2>Put coins on a star</h2>
      <p className="event-intro">
        Pick any star you’d like to see cleared, and add {GAMES.bounties.minStake} coins or more. They leave your balance right away. If nobody wins them in{" "}
        {GAMES.bounties.days} days, you get them back.
      </p>
      {!me ? (
        <p>
          <Link to="/login" onClick={() => rememberReturnPath("/games/bounties")}>
            Log in
          </Link>{" "}
          to put coins on a star.
        </p>
      ) : (
        list.data && <CoinForm board={board} list={list.data} preselected={list.data.find((s) => s.slug === params.get("star"))?.id ?? null} />
      )}
    </section>
  );
}

function CoinForm({ board, list, preselected }: { board: BountyBoard; list: StarSummary[]; preselected: number | null }) {
  const min = GAMES.bounties.minStake;
  const mine = useMyGames();
  const [starId, setStarId] = useState(preselected);
  const [amount, setAmount] = useState(String(min));
  const [done, setDone] = useState("");
  const add = useEdit(
    (input: { starId: number; coins: number }) => api.games.addBounty(input.starId, input.coins),
    (_, input) => {
      setDone(`${plural(input.coins, "coin")} added to ${starTitle(list.find((s) => s.id === input.starId)!)}.`);
      setStarId(null);
    },
  );
  const balance = mine.data?.coins ?? 0;
  if (!mine.data) return null;
  if (balance < min) return <p className="muted">You have {plural(balance, "coin")}, and need at least {min}.</p>;
  const open = board.open.find((b) => b.star.id === starId);
  const coins = Number(amount);
  return (
    <form
      className="stack edit-form pack-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (starId !== null) add.mutate({ starId, coins });
      }}
    >
      <StarChooser
        list={list}
        chosen={starId}
        onChoose={(id) => {
          setStarId(id);
          setDone("");
        }}
      />
      {open && (
        <p className="muted">
          This star already has {plural(open.pot, "coin")} on it. Yours are added, and it ends at the same time.
        </p>
      )}
      <label className="bounty-amount">
        Coins (you have {balance})
        <input type="number" min={min} max={balance} step={1} required value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <div className="row">
        <button disabled={starId === null || add.isPending}>Put them up</button>
        <span className="muted" role="status">
          {done}
        </span>
      </div>
      {add.isError && (
        <p className="error" role="alert">
          {add.error.message}
        </p>
      )}
    </form>
  );
}

function Claims({ claims }: { claims: BountyBoard["claims"] }) {
  return (
    <section>
      <h2>Won lately</h2>
      <ul className="plain star-lines">
        {claims.map((x) => (
          <li key={x.id} style={tierStyle(x.star.tier)}>
            <span className="tier-num" title={tierName(x.star.tier)}>
              {formatTier(x.star.tier)}
            </span>
            <span className="star-line-name">
              <Link to={`/stars/${x.star.slug}`}>{starTitle(x.star)}</Link>{" "}
              <span className="muted">
                <Link to={`/players/${x.player.slug}`}>{x.player.displayName}</Link>, {formatDay(x.claimedAt)}
              </span>
            </span>
            <span className="star-line-facts">{plural(x.pot, "coin")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

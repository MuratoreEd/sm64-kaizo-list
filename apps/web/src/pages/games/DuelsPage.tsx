import { duelOptions, duelRange, GAMES, type DuelList, type DuelSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../api";
import { rememberReturnPath, useAuth } from "../../auth";
import { QueryView, TierSelect } from "../../components";
import { plural } from "../../format";
import { duelState, Letters, useDuels } from "../../games/duels";
import { useEdit } from "../../mod/useEdit";
import { useMyClears } from "../../useMyClears";

export function DuelsPage() {
  const query = useDuels();
  const { me, loading } = useAuth();
  const rules = GAMES.duels;
  const pay = GAMES.rewards.duel;
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Duels</h1>
      <div className="event-intro">
        <p>
          You and another player set each other stars. Each round you both pick one that you’ve cleared and the other hasn’t. Clear yours in time or take a
          letter. The first to spell {rules.word} loses.
        </p>
        <p className="muted">
          The winner gets {pay.win.coins} coins and {pay.win.points} season points, the other player {pay.finish.coins} coins. Only your first duel a month with the
          same player pays.
        </p>
      </div>
      <QueryView query={query}>
        {(duels) => (
          <>
            {duels.mine.length > 0 && (
              <section>
                <h2>Yours</h2>
                <DuelRows duels={duels.mine} />
              </section>
            )}
            <section>
              <h2>Challenge someone</h2>
              {loading ? null : !me ? (
                <p>
                  <Link to="/login" onClick={() => rememberReturnPath("/games/duels")}>
                    Log in
                  </Link>{" "}
                  to start a duel.
                </p>
              ) : !me.player ? (
                <p className="muted">You need a clear on the list first, so there’s something to pick from.</p>
              ) : (
                <Challenge />
              )}
            </section>
            {others(duels).length > 0 && (
              <section>
                <h2>Everyone’s</h2>
                <DuelRows duels={others(duels)} />
              </section>
            )}
          </>
        )}
      </QueryView>
    </>
  );
}

/** The latest duels that aren’t already listed under yours. */
const others = ({ mine, recent }: DuelList) => recent.filter((d) => !mine.some((m) => m.id === d.id));

function DuelRows({ duels }: { duels: DuelSummary[] }) {
  return (
    <ul className="plain duel-list">
      {duels.map((d) => (
        <li key={d.id}>
          <Link to={`/games/duels/${d.id}`}>
            {d.challenger.displayName} and {d.opponent.displayName}
          </Link>
          <span>
            <Letters player={d.challenger} letters={d.letters} /> <Letters player={d.opponent} letters={d.letters} />
          </span>
          <span className={d.turn ? "duel-turn" : "muted"}>{duelState(d)}</span>
        </li>
      ))}
    </ul>
  );
}

function Challenge() {
  const { me } = useAuth();
  const navigate = useNavigate();
  const rules = GAMES.duels;
  const opponents = useQuery({ queryKey: ["games", "duel-opponents"], queryFn: api.games.duelOpponents });
  const [opponent, setOpponent] = useState("");
  const other = useQuery({ queryKey: ["player", opponent], queryFn: () => api.player(opponent), enabled: opponent !== "" });
  const mine = useMyClears();
  /** Null until it's changed by hand: then it follows the suggestion. */
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const [letters, setLetters] = useState<number>(rules.letters[0]);
  const [roundDays, setRoundDays] = useState<number>(rules.roundDays[1]);
  const send = useEdit(api.games.challenge, (r) => navigate(`/games/duels/${r.id}`));
  if (opponents.data?.length === 0) return <p className="muted">Nobody else has an account linked to a player yet.</p>;

  const theirs = other.data?.records.map((r) => r.star);
  const ready = mine && theirs;
  const shown = range ?? (ready ? duelRange(mine, theirs) : null);
  const ids = (list: { id: number }[]) => new Set(list.map((s) => s.id));
  const yours = ready && shown ? duelOptions(mine, ids(theirs), shown).length : 0;
  const forYou = ready && shown ? duelOptions(theirs, ids(mine), shown).length : 0;
  return (
    <form
      className="stack edit-form pack-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (shown) send.mutate({ opponent, tierMin: shown.from, tierMax: shown.to, letters, roundDays });
      }}
    >
      <label>
        Player
        <select
          required
          value={opponent}
          onChange={(e) => {
            setOpponent(e.target.value);
            setRange(null);
          }}
        >
          <option value="">Choose…</option>
          {opponents.data?.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.displayName}
            </option>
          ))}
        </select>
      </label>
      {opponent && !shown && <p className="muted">{other.isError ? `Couldn’t load: ${other.error.message}` : "Loading…"}</p>}
      {shown && (
        <>
          <div className="row">
            <label>
              From
              <TierSelect value={String(shown.from)} onChange={(t) => setRange({ ...shown, from: Number(t) })} />
            </label>
            <label>
              To
              <TierSelect value={String(shown.to)} onChange={(t) => setRange({ ...shown, to: Number(t) })} />
            </label>
          </div>
          <p className="muted" role="status">
            You can pick from {plural(yours, "star")}, and they from {forYou}.
            {Math.min(yours, forYou) < letters && ` Each of you needs at least ${letters}, so try a wider range.`}
          </p>
          <div className="row">
            <label>
              Game
              <select value={letters} onChange={(e) => setLetters(Number(e.target.value))}>
                {rules.letters.map((n) => (
                  <option key={n} value={n}>
                    {n === rules.word.length ? "Full" : "Short"}: {rules.word.slice(0, n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Time for each star
              <select value={roundDays} onChange={(e) => setRoundDays(Number(e.target.value))}>
                {rules.roundDays.map((n) => (
                  <option key={n} value={n}>
                    {n} days
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row">
            <button disabled={send.isPending || Math.min(yours, forYou) < letters}>Send the challenge</button>
            <span className="muted">They have {rules.expireDays} days to answer. The site can’t notify them, so tell them.</span>
          </div>
        </>
      )}
      {send.isError && (
        <p className="error" role="alert">
          {send.error.message}
        </p>
      )}
    </form>
  );
}

import { GAMES, type DuelAction, type DuelDetail, type DuelStar } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../api";
import { useAuth } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, starTitle, tierName } from "../../format";
import { duelState, Letters, rangeText } from "../../games/duels";
import { Countdown } from "../../games/events";
import { PlayerLink } from "../../games/PlayerLink";
import { useEdit } from "../../mod/useEdit";
import { StarChooser } from "../../StarChooser";
import { tierStyle } from "../../tiers";

const RESULT = { hit: "Cleared", miss: "Took a letter", pass: "No star, so no letter" };

export function DuelPage() {
  const id = Number(useParams().id);
  const { me } = useAuth();
  const query = useQuery({ queryKey: ["games", "duel", id, me?.id], queryFn: () => api.games.duel(id) });
  return (
    <>
      <p className="muted">
        <Link to="/games/duels">← Duels</Link>
      </p>
      <QueryView query={query}>{(duel) => <Duel duel={duel} />}</QueryView>
    </>
  );
}

function Duel({ duel }: { duel: DuelDetail }) {
  const past = duel.rounds.filter((r) => duel.status !== "active" || r.round !== duel.round);
  return (
    <>
      <h1 className="duel-heading">
        {duel.challenger.displayName} <span className="muted">and</span> {duel.opponent.displayName}
      </h1>
      <ul className="plain duel-sides">
        {(["challenger", "opponent"] as const).map((side) => (
          <li key={side}>
            <span>
              <PlayerLink player={duel[side]} />
              {duel.you === side && <span className="muted"> (you)</span>}
            </span>
            <Letters player={duel[side]} letters={duel.letters} />
          </li>
        ))}
      </ul>
      <p className="muted">
        Stars from {rangeText(duel)} · {duel.roundDays} days for each · {duelState(duel)}
      </p>
      {duel.status === "challenged" && <Answer duel={duel} />}
      {duel.status === "active" && <Round duel={duel} />}
      {past.length > 0 && (
        <section>
          <h2>{duel.status === "active" ? "Past rounds" : "Rounds"}</h2>
          {past.map((r) => (
            <div key={r.round} className="duel-round">
              <h3>Round {r.round}</h3>
              <Stars duel={duel} round={r} />
            </div>
          ))}
        </section>
      )}
      {duel.status === "active" && duel.you && (
        <div className="duel-giveup">
          <Action duel={duel} action="give-up" label="Give up" confirmText="Give up this duel? The other player wins." />
        </div>
      )}
    </>
  );
}

function Action({ duel, action, label, primary = false, confirmText }: { duel: DuelDetail; action: DuelAction; label: string; primary?: boolean; confirmText?: string }) {
  const act = useEdit(() => api.games.duelAction(duel.id, action));
  return (
    <>
      <button className={primary ? undefined : "secondary"} disabled={act.isPending} onClick={() => (!confirmText || confirm(confirmText)) && act.mutate(undefined)}>
        {label}
      </button>
      {act.isError && (
        <span className="error" role="alert">
          {act.error.message}
        </span>
      )}
    </>
  );
}

function Answer({ duel }: { duel: DuelDetail }) {
  if (duel.you === "challenger")
    return (
      <div className="row">
        <span>Waiting for {duel.opponent.displayName} to answer. The site can’t notify them, so tell them.</span>
        <Action duel={duel} action="cancel" label="Take it back" />
      </div>
    );
  if (duel.you !== "opponent") return <p>Waiting for {duel.opponent.displayName} to answer.</p>;
  return (
    <div className="row">
      <Action duel={duel} action="accept" label="Accept" primary />
      <Action duel={duel} action="decline" label="Decline" />
    </div>
  );
}

function Round({ duel }: { duel: DuelDetail }) {
  const round = duel.rounds.find((r) => r.round === duel.round);
  return (
    <section>
      <h2>Round {duel.round}</h2>
      {round ? (
        <>
          <p>
            <Countdown event={{ endsAt: duel.playBy! }} />. A clear counts if you submit it in time with its date, also when a mod only gets to it later.
          </p>
          <Stars duel={duel} round={round} />
        </>
      ) : duel.turn === "pick" ? (
        <PickStar duel={duel} />
      ) : (
        <p>
          {duel.you ? "You’ve picked. Waiting for the other player." : "Both are picking a star for the other."} The site picks for anyone who hasn’t by then:{" "}
          <Countdown event={{ endsAt: duel.pickBy! }} />.
        </p>
      )}
    </section>
  );
}

function PickStar({ duel }: { duel: DuelDetail }) {
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const [starId, setStarId] = useState<number | null>(null);
  const pick = useEdit((id: number) => api.games.duelPick(duel.id, id));
  const other = duel[duel.you === "challenger" ? "opponent" : "challenger"].displayName;
  if (!duel.options.length)
    return (
      <p>
        You have no star left that {other} hasn’t cleared, so they get a free pass this round. <Countdown event={{ endsAt: duel.pickBy! }} />.
      </p>
    );
  const options = new Set(duel.options);
  return (
    <form
      className="stack edit-form pack-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (starId !== null) pick.mutate(starId);
      }}
    >
      <p>
        Pick a star for {other}. Only the {duel.options.length} that you’ve cleared and they haven’t show up here. They see it once you’ve both picked. After{" "}
        {GAMES.duels.pickHours} hours the site picks for you: <Countdown event={{ endsAt: duel.pickBy! }} />.
      </p>
      {list.data && <StarChooser list={list.data.filter((s) => options.has(s.id))} chosen={starId} onChoose={setStarId} />}
      <div>
        <button disabled={starId === null || pick.isPending}>Set this star</button>
      </div>
      {pick.isError && (
        <p className="error" role="alert">
          {pick.error.message}
        </p>
      )}
    </form>
  );
}

function Stars({ duel, round }: { duel: DuelDetail; round: DuelDetail["rounds"][number] }) {
  return (
    <ul className="plain star-lines">
      {(["challenger", "opponent"] as const).map((side) => {
        const pick = round[side];
        return pick && <StarFor key={side} duel={duel} side={side} pick={pick} />;
      })}
    </ul>
  );
}

function StarFor({ duel, side, pick }: { duel: DuelDetail; side: "challenger" | "opponent"; pick: DuelStar }) {
  const { star } = pick;
  const playing = duel.status === "active" && !pick.result;
  return (
    <li style={tierStyle(star?.tier ?? null)}>
      {star ? (
        <span className="tier-num" title={tierName(star.tier)}>
          {formatTier(star.tier)}
        </span>
      ) : (
        <span className="muted">–</span>
      )}
      <span className="star-line-name">
        {duel[side].displayName}: {star ? <Link to={`/stars/${star.slug}`}>{starTitle(star)}</Link> : "no star"}
        {star && pick.pickedBySite && <span className="muted"> picked by the site</span>}
      </span>
      <span className="star-line-facts">
        {pick.result ? (
          pick.result === "hit" ? <strong>{RESULT.hit}</strong> : RESULT[pick.result]
        ) : pick.waiting ? (
          "Waiting for a mod"
        ) : playing && duel.you === side && star ? (
          <Link to={`/submit?star=${star.slug}`}>Submit</Link>
        ) : (
          <span className="muted">Not yet</span>
        )}
      </span>
    </li>
  );
}

import { squareLabel, squareText, type BingoCardForReview, type EventPick, type GuessPick, type TitleAction, type TitleForReview, type PackAction, type PackForReview } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, starTitle } from "../../format";
import { formatDay, slotName } from "../../games/events";
import { monthName, useBoss } from "../../games/monthly";
import { StartersEditor } from "../../mod/StartersEditor";
import { useEdit } from "../../mod/useEdit";
import { StarChooser } from "../../StarChooser";
import { tierStyle } from "../../tiers";

export function ModGamesPage() {
  return (
    <RequireRole role="mod">
      <h1>Games</h1>
      <EventPicks />
      <GuessClips />
      <Titles />
      <Packs />
      <BossHealth />
      <BingoCards />
      <Starters />
    </RequireRole>
  );
}

function EventPicks() {
  const query = useQuery({ queryKey: ["mod", "events"], queryFn: api.mod.events });
  return (
    <section>
      <h2>Daily and weekly stars</h2>
      <p className="muted">
        The site picks these at random about a week ahead. Only mods can see the ones that haven’t started, so keep them to yourself. You can swap one
        until someone submits a clear for it.
      </p>
      <QueryView query={query}>
        {(events) => (
          <ul className="plain history">
            {events.map((e) => (
              <Pick key={e.id} event={e} />
            ))}
          </ul>
        )}
      </QueryView>
    </section>
  );
}

function Pick({ event }: { event: EventPick }) {
  const [choosing, setChoosing] = useState(false);
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars, enabled: choosing });
  const swap = useEdit((starId: number | null) => api.mod.setEvent(event.id, starId), () => setChoosing(false));
  const running = Date.parse(event.startsAt) <= Date.now();
  return (
    <li>
      <div className="row spread">
        <span style={tierStyle(event.star.tier)}>
          <strong>
            {formatDay(event.startsAt)} {event.kind}
            {event.slot && `, ${slotName[event.slot].toLowerCase()}`}
          </strong>
          {running && <span className="chip small">on now</span>}{" "}
          <span className="tier-num">{formatTier(event.star.tier)}</span> <Link to={`/stars/${event.star.slug}`}>{starTitle(event.star)}</Link>
          {event.pickedBy && <span className="muted small-inline"> · picked by {event.pickedBy}</span>}
        </span>
        {event.taken ? (
          <span className="muted small-inline">has submissions</span>
        ) : (
          <span className="row">
            <button className="secondary small" disabled={swap.isPending} onClick={() => swap.mutate(null)}>
              Another random one
            </button>
            <button className="secondary small" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)}>
              {choosing ? "Cancel" : "Choose…"}
            </button>
          </span>
        )}
      </div>
      {choosing && list.data && <StarChooser list={list.data} chosen={null} onChoose={(id) => id !== null && swap.mutate(id)} />}
      {swap.isError && <p className="error">{swap.error.message}</p>}
    </li>
  );
}

function GuessClips() {
  const query = useQuery({ queryKey: ["mod", "guess"], queryFn: api.mod.guessClips, retry: false });
  return (
    <section>
      <h2>Guess the Tier clips</h2>
      <p className="muted">Picked two days ahead. Swap one whose video doesn’t work or shows more than the star, until someone has guessed it.</p>
      <QueryView query={query}>
        {(clips) => (
          <ul className="plain history">
            {clips.map((clip) => (
              <Clip key={`${clip.day} ${clip.round}`} clip={clip} />
            ))}
          </ul>
        )}
      </QueryView>
    </section>
  );
}

function Clip({ clip }: { clip: GuessPick }) {
  const [choosing, setChoosing] = useState(false);
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars, enabled: choosing });
  const swap = useEdit((starId: number | null) => api.mod.setGuessClip(clip.day, clip.round, starId), () => setChoosing(false));
  return (
    <li>
      <div className="row spread">
        <span style={tierStyle(clip.star.tier)}>
          <strong>
            {formatDay(clip.day)}, clip {clip.round}
          </strong>{" "}
          <span className="tier-num">{formatTier(clip.star.tier)}</span> <Link to={`/stars/${clip.star.slug}`}>{starTitle(clip.star)}</Link> ·{" "}
          <a href={clip.videoUrl} target="_blank" rel="noreferrer">
            video
          </a>
        </span>
        {clip.taken ? (
          <span className="muted small-inline">has guesses</span>
        ) : (
          <span className="row">
            <button className="secondary small" disabled={swap.isPending} onClick={() => swap.mutate(null)}>
              Another random one
            </button>
            <button className="secondary small" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)}>
              {choosing ? "Cancel" : "Choose…"}
            </button>
          </span>
        )}
      </div>
      {choosing && list.data && <StarChooser list={list.data} chosen={null} onChoose={(id) => id !== null && swap.mutate(id)} />}
      {swap.isError && <p className="error">{swap.error.message}</p>}
    </li>
  );
}

function Titles() {
  const query = useQuery({ queryKey: ["mod", "titles"], queryFn: api.mod.titles, retry: false });
  return (
    <section>
      <h2>Player titles</h2>
      <p className="muted">
        Lines players wrote for their own page, newest first. They show straight away; only slurs and hate speech are stopped. What they bought stays theirs when you
        remove one.
      </p>
      <QueryView query={query}>
        {(titles) =>
          titles.length === 0 ? (
            <p className="muted">Nobody has a title yet.</p>
          ) : (
            <ul className="plain history">
              {titles.map((t) => (
                <Title key={t.userId} title={t} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </section>
  );
}

function Title({ title: t }: { title: TitleForReview }) {
  const act = useEdit((action: TitleAction) => api.mod.titleAction(t.userId, action));
  const button = (action: TitleAction, label: string) => (
    <button className="secondary small" disabled={act.isPending} onClick={() => act.mutate(action)}>
      {label}
    </button>
  );
  return (
    <li>
      <div className="row spread">
        <span className="long-text">
          {t.title && <>“{t.title}” </>}
          <span className="muted">
            {t.slug ? <Link to={`/players/${t.slug}`}>{t.name}</Link> : t.name}
            {t.setAt && `, ${t.setAt.slice(0, 10)}`}
          </span>
          {t.blocked && <span className="badge">can’t set titles</span>}
        </span>
        <span className="row">
          {t.title && button("remove", "Remove")}
          {t.blocked ? button("unblock", "Allow titles again") : button("block", "Remove and stop them")}
        </span>
      </div>
      {act.isError && <p className="error">{act.error.message}</p>}
    </li>
  );
}

function BossHealth() {
  const query = useBoss();
  return (
    <section>
      <h2>Bowser’s health</h2>
      <p className="muted">
        Set by the site each month from how much damage the last three did. Change it if it’s clearly off. <Link to="/games/bowser">This month’s fight</Link>
      </p>
      <QueryView query={query}>{(b) => (b.defeatedAt ? <p>He has been beaten this month.</p> : <HealthForm key={b.hp} hp={b.hp} damage={b.damage} />)}</QueryView>
    </section>
  );
}

function HealthForm({ hp, damage }: { hp: number; damage: number }) {
  const [value, setValue] = useState(String(hp));
  const save = useEdit(api.mod.setBossHealth);
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        if (Number(value) > damage || confirm("He has taken that much already, so he falls right away and everyone is paid. Go ahead?")) save.mutate(Number(value));
      }}
    >
      <label className="row">
        Health
        <input type="number" min={100} max={100000} required value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      <button className="secondary" disabled={save.isPending || Number(value) === hp}>
        Save
      </button>
      <span className="muted">{damage} damage so far</span>
      {save.isError && <span className="error">{save.error.message}</span>}
    </form>
  );
}

function BingoCards() {
  const query = useQuery({ queryKey: ["mod", "bingo"], queryFn: api.mod.bingo, retry: false });
  return (
    <section>
      <h2>Next month’s bingo cards</h2>
      <p className="muted">Made a week before the month starts. Until then you can swap any square, and only mods can see them.</p>
      <QueryView query={query}>
        {(cards) => (cards.length === 0 ? <p className="muted">Not made yet.</p> : cards.map((card) => <NextCard key={card.month + card.level} card={card} />))}
      </QueryView>
    </section>
  );
}

function NextCard({ card }: { card: BingoCardForReview }) {
  const swap = useEdit((index: number) => api.mod.swapSquare(card.month, card.level, index));
  return (
    <details>
      <summary>
        {monthName(card.month)}, {card.level}
      </summary>
      <ol className="history bingo-review">
        {card.squares.map((s, i) => (
          <li key={i}>
            <div className="row spread">
              <span>
                <strong>{squareLabel(s)}</strong> <span className="muted">{squareText(s)}</span>
              </span>
              {s.type !== "free" && (
                <button className="secondary small" disabled={swap.isPending} onClick={() => swap.mutate(i)}>
                  Swap<span className="visually-hidden"> {squareLabel(s)}</span>
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {swap.isError && <p className="error">{swap.error.message}</p>}
    </details>
  );
}

function Packs() {
  const query = useQuery({ queryKey: ["mod", "packs"], queryFn: api.mod.packs, retry: false });
  return (
    <section>
      <h2>Reported and hidden packs</h2>
      <p className="muted">
        You can feature, hide or edit any pack from its own page. <Link to="/games/packs">All packs</Link>
      </p>
      <QueryView query={query}>
        {(packs) =>
          packs.length === 0 ? (
            <p className="muted">Nothing here.</p>
          ) : (
            <ul className="plain history">
              {packs.map((p) => (
                <ReportedPack key={p.id} pack={p} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </section>
  );
}

function Starters() {
  const query = useQuery({ queryKey: ["games", "first-steps"], queryFn: api.games.firstSteps, retry: false });
  return (
    <section>
      <h2>First Steps stars</h2>
      <p className="muted">
        The stars newcomers choose from on <Link to="/games/first-steps">First Steps</Link>, easiest first. About 12 is good. Check that each one’s hack has
        a working download, and say how to reach the star: which course it’s in, or where to get a save file.
      </p>
      <QueryView query={query}>{(stars) => <StartersEditor key={JSON.stringify(stars.map((s) => [s.id, s.howTo]))} stars={stars} />}</QueryView>
    </section>
  );
}

function ReportedPack({ pack }: { pack: PackForReview }) {
  const act = useEdit((action: PackAction) => api.mod.packAction(pack.id, action));
  const button = (action: PackAction, label: string) => (
    <button className="secondary small" disabled={act.isPending} onClick={() => act.mutate(action)}>
      {label}
    </button>
  );
  return (
    <li>
      <div className="row spread">
        <span>
          <Link to={`/games/packs/${pack.slug}`}>{pack.title}</Link> <span className="muted">by {pack.author}</span>
          {pack.status === "hidden" && <span className="badge">hidden</span>}
        </span>
        <span className="row">
          {pack.reports.length > 0 && button("dismiss", "Dismiss reports")}
          {pack.status === "hidden" ? button("unhide", "Unhide") : button("hide", "Hide")}
        </span>
      </div>
      {pack.reports.map((r) => (
        <p key={r.by + r.createdAt} className="muted small-inline">
          {r.by}, {r.createdAt.slice(0, 10)}: “{r.reason}”
        </p>
      ))}
      {act.isError && <p className="error">{act.error.message}</p>}
    </li>
  );
}

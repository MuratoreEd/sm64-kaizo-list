import { HACK_LINK_TIER, type HackClearPlan, type StarSummary, type TierVoteInput } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../api";
import { RequireRole, useAuth } from "../auth";
import { QueryView } from "../components";
import { formatHacks, formatTier, plural, tierName } from "../format";
import { HackFilter } from "../HackFilter";
import { HackPicker } from "../mod/HackPicker";
import { useEdit } from "../mod/useEdit";
import { allHacks, starMatcher } from "../starFilter";
import { TierVoteForm, type Clear } from "../TierVote";
import { tierStyle } from "../tiers";

export function SubmitPage() {
  return (
    <RequireRole role="user">
      <Submit />
    </RequireRole>
  );
}

type Kind = "clear" | "star" | "hack";

const TITLES: Record<Kind, string> = { clear: "Submit a clear", star: "Submit a new star", hack: "Submit a full hack" };

function Submit() {
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("new") === "star" ? "star" : params.get("new") === "hack" ? "hack" : "clear";
  const setKind = (k: Kind) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (k !== "clear") next.set("new", k);
        else next.delete("new");
        return next;
      },
      { replace: true },
    );
  const [sent, setSent] = useState<{ kind: Kind; title: string } | null>(null);

  if (me!.banned)
    return (
      <div className="narrow">
        <h1>Submit</h1>
        <p>You’re banned from the list, so you can’t submit clears or stars.</p>
      </div>
    );

  if (me!.pendingClaim)
    return (
      <div className="narrow">
        <h1>Submit</h1>
        <p>
          Your request to be linked to <strong>{me!.pendingClaim.player.displayName}</strong> is still waiting for a mod. Once it’s
          approved you can submit clears and stars here.
        </p>
      </div>
    );

  return (
    <div className="narrow">
      <h1>{TITLES[kind]}</h1>
      <div className="tabs">
        <button className={kind === "clear" ? "tab active" : "tab"} onClick={() => setKind("clear")}>
          Clear of a listed star
        </button>
        <button className={kind === "hack" ? "tab active" : "tab"} onClick={() => setKind("hack")}>
          Full hack
        </button>
        <button className={kind === "star" ? "tab active" : "tab"} onClick={() => setKind("star")}>
          New star
        </button>
      </div>
      {sent && (
        <p className="flash">
          Submitted {sent.kind === "star" ? "the new star " : sent.kind === "hack" ? "your full run of " : ""}
          {sent.title}. A mod will check it; you can follow it on <Link to="/account">your account page</Link>.
        </p>
      )}
      <p className="muted">
        Submitting as{" "}
        {me!.player ? (
          <Link to={`/players/${me!.player.slug}`}>{me!.player.displayName}</Link>
        ) : (
          <>a new player (see below)</>
        )}
        . A mod watches the video before anything goes on the list.
      </p>
      {kind === "clear" ? (
        <ClearForm onSent={(title) => setSent({ kind: "clear", title })} />
      ) : kind === "hack" ? (
        <FullHackForm onSent={(title) => setSent({ kind: "hack", title })} />
      ) : (
        <NewStarForm onSent={(title) => setSent({ kind: "star", title })} />
      )}
    </div>
  );
}

/** Your clears, to compare stars with in the tier vote (none when you're not on the list yet). */
function useMyClears(): Clear[] | undefined {
  const { me } = useAuth();
  const slug = me?.player?.slug;
  const query = useQuery({ queryKey: ["player", slug], queryFn: () => api.player(slug!), enabled: !!slug });
  if (!slug) return [];
  return query.data?.records.map((r) => r.star);
}

/** Player name field, for accounts that aren't linked to a player yet. */
function NewPlayerName({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label>
      Your player name on the list
      <input value={value} onChange={(e) => onChange(e.target.value)} required maxLength={60} />
      <span className="muted small-inline">
        You’re not on the list yet, so a mod will add you with this name. Already on it under some name? Claim it from{" "}
        <Link to="/account">your account page</Link> first.
      </span>
    </label>
  );
}

function ClearForm({ onSent }: { onSent: (title: string) => void }) {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const [starId, setStarId] = useState<number | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [noVideo, setNoVideo] = useState(false);
  const [noVideoReason, setNoVideoReason] = useState("");
  const [achievedAt, setAchievedAt] = useState("");
  const [note, setNote] = useState("");
  const [newPlayerName, setNewPlayerName] = useState(me!.displayName);
  const [vote, setVote] = useState<TierVoteInput | null>(null);
  const clears = useMyClears();

  const preselected = stars.data?.find((s) => s.slug === params.get("star"))?.id ?? null;
  const chosen = starId ?? preselected;
  const chosenStar = stars.data?.find((s) => s.id === chosen);
  const submit = useEdit(
    () =>
      api.submit({
        starId: chosen!,
        videoUrl: noVideo ? null : videoUrl.trim(),
        noVideoReason: noVideo ? noVideoReason.trim() : null,
        achievedAt: achievedAt || null,
        note: note.trim() || null,
        newPlayerName: me!.player ? null : newPlayerName.trim(),
        vote,
      }),
    () => {
      onSent(chosenStar ? `${chosenStar.stage} – ${chosenStar.name}` : "your clear");
      setVideoUrl("");
      setNoVideo(false);
      setNoVideoReason("");
      setAchievedAt("");
      setNote("");
      setStarId(null);
      setVote(null);
    },
  );

  return (
    <QueryView query={stars}>
      {(list) => (
        <form
          className="card stack edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit.mutate(undefined);
          }}
        >
          <StarChooser
            list={list}
            chosen={chosen}
            onChoose={(id) => {
              setStarId(id);
              setVote(null);
            }}
          />
          {!noVideo && (
            <label>
              Video link
              <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} required placeholder="https://youtu.be/…" />
              <span className="muted small-inline">The full clear, start to finish. YouTube, Twitch, Bilibili, etc.</span>
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={noVideo} onChange={(e) => setNoVideo(e.target.checked)} />
            <span>No video</span>
          </label>
          {noVideo && (
            <label>
              Why is there no video?
              <textarea
                value={noVideoReason}
                onChange={(e) => setNoVideoReason(e.target.value)}
                required
                rows={3}
                maxLength={1000}
                placeholder="e.g. recording failed, cleared on stream before VODs were saved…"
              />
              <span className="muted small-inline">A mod reads this to decide whether to accept the clear without a video.</span>
            </label>
          )}
          <label>
            <span>
              Date cleared <span className="muted small-inline">(optional)</span>
            </span>
            <input type="date" value={achievedAt} onChange={(e) => setAchievedAt(e.target.value)} />
          </label>
          {!me!.player && <NewPlayerName value={newPlayerName} onChange={setNewPlayerName} />}
          {chosenStar && clears && (
            <TierVoteForm
              key={chosenStar.id}
              clears={clears}
              starId={chosenStar.id}
              currentTier={chosenStar.tier}
              topTier={list[0]?.tier ?? chosenStar.tier}
              onChange={setVote}
            />
          )}
          <label>
            <span>
              Note for the mods <span className="muted small-inline">(optional)</span>
            </span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} />
          </label>
          {submit.isError && <p className="error">{submit.error.message}</p>}
          <div>
            <button type="submit" disabled={submit.isPending || !chosen}>
              Submit
            </button>
          </div>
        </form>
      )}
    </QueryView>
  );
}

/** Most search results listed at once; type more to narrow it down. */
const PICKER_RESULTS = 20;

/**
 * Picks a star by searching (stage, name or hack) and an optional hack filter, never one long
 * dropdown. Runs on the loaded list: no requests.
 */
function StarChooser({ list, chosen, onChoose }: { list: StarSummary[]; chosen: number | null; onChoose: (id: number | null) => void }) {
  const [search, setSearch] = useState("");
  const [hack, setHack] = useState("");
  const hackOptions = useMemo(() => allHacks(list), [list]);
  const filtering = search.trim() !== "" || hack !== "";
  const matches = useMemo(() => (filtering ? list.filter(starMatcher(search, hack)) : []), [list, filtering, search, hack]);
  const picked = list.find((s) => s.id === chosen);

  if (picked)
    return (
      <div className="stack star-chooser">
        <span>Star</span>
        <div className="row chosen-star" style={tierStyle(picked.tier)}>
          <span className="tier-num">{formatTier(picked.tier)}</span>
          <strong>
            {picked.stage} – {picked.name}
          </strong>
          <span className="muted">{formatHacks(picked.hacks)}</span>
          <button type="button" className="secondary tiny" onClick={() => onChoose(null)}>
            Change
          </button>
        </div>
      </div>
    );

  return (
    <div className="stack star-chooser">
      <span>Star</span>
      <div className="row list-filters">
        <input
          type="search"
          className="star-search"
          placeholder="Search stars or hacks…"
          aria-label="Search stars by stage, name or hack"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          // Enter picks the first match instead of submitting the form.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (matches[0]) onChoose(matches[0].id);
          }}
        />
        <HackFilter hacks={hackOptions} value={hack} onChange={setHack} />
      </div>
      {!filtering ? (
        <span className="muted small-inline">Type part of the stage, star or hack name, e.g. “strange sands sm74”.</span>
      ) : matches.length === 0 ? (
        <span className="muted small-inline">No star on the list matches. If it isn’t on the list yet, submit it as a new star.</span>
      ) : (
        <ul className="plain picker-results">
          {matches.slice(0, PICKER_RESULTS).map((s) => (
            <li key={s.id} style={tierStyle(s.tier)}>
              <button type="button" className="picker-result" onClick={() => onChoose(s.id)}>
                <span className="tier-num">{formatTier(s.tier)}</span> {s.stage} – {s.name} <span className="muted">{formatHacks(s.hacks)}</span>
              </button>
            </li>
          ))}
          {matches.length > PICKER_RESULTS && (
            <li className="muted small-inline">
              {matches.length - PICKER_RESULTS} more match. Type more to narrow it down.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function NewStarForm({ onSent }: { onSent: (title: string) => void }) {
  const { me } = useAuth();
  const clears = useMyClears();
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const [stage, setStage] = useState("");
  const [name, setName] = useState("");
  const [vote, setVote] = useState<TierVoteInput | null>(null);
  const [voteKey, setVoteKey] = useState(0);
  const [hacks, setHacks] = useState<string[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [ownClear, setOwnClear] = useState(true);
  const [achievedAt, setAchievedAt] = useState("");
  const [note, setNote] = useState("");
  const [newPlayerName, setNewPlayerName] = useState(me!.displayName);

  const submit = useEdit(
    () =>
      api.submit({
        newStar: { stage: stage.trim(), name: name.trim(), tier: vote!.pickedTier, hacks, ownClear },
        vote,
        videoUrl: videoUrl.trim(),
        achievedAt: ownClear ? achievedAt || null : null,
        note: note.trim() || null,
        newPlayerName: ownClear && !me!.player ? newPlayerName.trim() : null,
      }),
    () => {
      onSent(`${stage.trim()} – ${name.trim()}`);
      setStage("");
      setName("");
      setVote(null);
      setVoteKey((k) => k + 1);
      setHacks([]);
      setVideoUrl("");
      setAchievedAt("");
      setNote("");
    },
  );

  return (
    <form
      className="card stack edit-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit.mutate(undefined);
      }}
    >
      <label>
        Stage name
        <input value={stage} onChange={(e) => setStage(e.target.value)} required maxLength={100} placeholder="e.g. Bob-omb Battlefield" />
      </label>
      <label>
        Star name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={150} placeholder="e.g. Red Coins" />
      </label>
      <div className="stack">
        Hack
        <HackPicker value={hacks} onChange={setHacks} />
      </div>
      {clears && stars.data ? (
        <TierVoteForm
          key={voteKey}
          clears={clears}
          starId={null}
          currentTier={null}
          topTier={stars.data[0]?.tier ?? 1}
          onChange={setVote}
          required
        />
      ) : (
        <p className="muted">Loading your clears…</p>
      )}
      <label>
        Video link
        <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} required placeholder="https://youtu.be/…" />
        <span className="muted small-inline">A full clear of the star, start to finish.</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={ownClear} onChange={(e) => setOwnClear(e.target.checked)} />
        <span>This is my own clear: add it to my clears when the star is approved.</span>
      </label>
      {ownClear && (
        <label>
          <span>
            Date cleared <span className="muted small-inline">(optional)</span>
          </span>
          <input type="date" value={achievedAt} onChange={(e) => setAchievedAt(e.target.value)} />
        </label>
      )}
      {ownClear && !me!.player && <NewPlayerName value={newPlayerName} onChange={setNewPlayerName} />}
      <label>
        <span>
          Note for the mods <span className="muted small-inline">(optional)</span>
        </span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} />
      </label>
      {submit.isError && <p className="error">{submit.error.message}</p>}
      <div>
        <button
          type="submit"
          disabled={submit.isPending || hacks.length === 0 || !vote}
          title={hacks.length === 0 ? "Add the star's hack first" : !vote ? "Place the star with the tier vote first" : undefined}
        >
          Submit star
        </button>
      </div>
    </form>
  );
}

/** Picks the hack, then the run's details for it. */
function FullHackForm({ onSent }: { onSent: (title: string) => void }) {
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const [hack, setHack] = useState("");
  return (
    <QueryView query={stars}>
      {(list) => {
        const hacks = allHacks(list);
        const picked = hacks.find((h) => h.abbreviation === hack);
        return (
          <div className="card stack edit-form">
            <p className="muted small-inline">
              Beat a whole hack in one run? Submit every listed star of it at once instead of one by one. Link the full
              run, then give the exact time of the stars it asks for.
            </p>
            <div className="stack">
              Hack
              <HackFilter hacks={hacks} value={hack} onChange={setHack} label="Hack" placeholder="Search hacks…" />
            </div>
            {picked && <HackRunForm key={picked.id} hackId={picked.id} onSent={onSent} />}
          </div>
        );
      }}
    </QueryView>
  );
}

type PlanStar = HackClearPlan["stars"][number];

function StarLine({ star }: { star: PlanStar["star"] }) {
  return (
    <span style={tierStyle(star.tier)}>
      <span className="tier-num">{formatTier(star.tier)}</span> {star.stage} – {star.name}
    </span>
  );
}

function HackRunForm({ hackId, onSent }: { hackId: number; onSent: (title: string) => void }) {
  const { me } = useAuth();
  // Every fetch draws new spot checks and only the latest can be submitted, so fetch once per visit:
  // never again in the background (that would swap the stars mid-fill), and nothing kept for next time.
  const plan = useQuery({
    queryKey: ["hack-plan", hackId],
    queryFn: () => api.hackClearPlan(hackId),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const [parts, setParts] = useState([""]);
  const [links, setLinks] = useState<Record<number, string>>({});
  const [achievedAt, setAchievedAt] = useState("");
  const [note, setNote] = useState("");
  const [newPlayerName, setNewPlayerName] = useState(me!.displayName);

  const submit = useEdit(
    (p: HackClearPlan) =>
      api.submitHack({
        hackId,
        videoUrls: parts.map((u) => u.trim()).filter(Boolean),
        links: Object.entries(links)
          .filter(([, u]) => u.trim())
          .map(([starId, u]) => ({ starId: Number(starId), videoUrl: u.trim() })),
        spotCheck: p.spotCheck,
        achievedAt: achievedAt || null,
        note: note.trim() || null,
        newPlayerName: me!.player ? null : newPlayerName.trim(),
      }).then(() => p),
    (p) => {
      onSent(`${p.hack.abbreviation} (${plural(p.stars.filter((s) => s.state === "open").length, "star")})`);
      setParts([""]);
      setLinks({});
      setAchievedAt("");
      setNote("");
    },
  );

  const linkInput = (s: PlanStar, required: boolean, spotCheck = false) => (
    <li key={s.star.id} className="stack hack-link">
      <span>
        <StarLine star={s.star} />
        {spotCheck && <span className="chip small">spot check</span>}
      </span>
      <input
        type="url"
        value={links[s.star.id] ?? ""}
        onChange={(e) => setLinks((l) => ({ ...l, [s.star.id]: e.target.value }))}
        required={required}
        placeholder="https://youtu.be/…?t=1h02m30s"
        aria-label={`Timed link for ${s.star.stage} – ${s.star.name}`}
      />
    </li>
  );

  return (
    <QueryView query={plan}>
      {(p) => {
        const open = p.stars.filter((s) => s.state === "open");
        const done = p.stars.filter((s) => s.state !== "open");
        const hard = open.filter((s) => s.star.tier >= HACK_LINK_TIER);
        const spot = open.filter((s) => s.star.tier < HACK_LINK_TIER && p.spotCheck.includes(s.star.id));
        const rest = open.filter((s) => s.star.tier < HACK_LINK_TIER && !p.spotCheck.includes(s.star.id));

        if (!open.length)
          return (
            <p className="muted">
              Every listed star of {p.hack.abbreviation} is already on your clears or waiting for a mod. Nothing to submit.
            </p>
          );

        return (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              submit.mutate(p);
            }}
          >
            <p>
              This submits <strong>{plural(open.length, "star")}</strong> of {p.hack.name ?? p.hack.abbreviation}
              {done.length > 0 && <span className="muted"> ({done.length} already on your clears or waiting for a mod)</span>}.
            </p>

            <div className="stack">
              <span>Full run</span>
              {parts.map((u, i) => (
                <div key={i} className="row">
                  <input
                    type="url"
                    value={u}
                    onChange={(e) => setParts((ps) => ps.map((x, j) => (j === i ? e.target.value : x)))}
                    required={i === 0}
                    placeholder={parts.length > 1 ? `Part ${i + 1}: https://youtu.be/…` : "https://youtu.be/…"}
                    aria-label={parts.length > 1 ? `Part ${i + 1}` : "Full run video link"}
                  />
                  {parts.length > 1 && (
                    <button type="button" className="secondary tiny" onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <span className="muted small-inline">
                The whole run, or at least every listed star in it. Split over several videos?{" "}
                <button type="button" className="link-button" onClick={() => setParts((ps) => [...ps, ""])}>
                  Add a part
                </button>
              </span>
            </div>

            <div className="stack">
              <span>Timed links</span>
              <span className="muted small-inline">
                Link the moment each of these stars starts in your video (e.g. <code>?t=1h02m30s</code>).{" "}
                {hard.length > 0 && <>Stars from {tierName(HACK_LINK_TIER)} up always need one. </>}
                {spot.length > 0 && (
                  <>
                    The <strong>spot checks</strong> are picked at random from the rest of the hack, new ones every time this page
                    loads, so have the whole run ready.
                  </>
                )}
              </span>
              <ul className="plain stack">
                {hard.map((s) => linkInput(s, true))}
                {spot.map((s) => linkInput(s, true, true))}
              </ul>
            </div>

            {rest.length > 0 && (
              <details>
                <summary>Link other stars (optional)</summary>
                <span className="muted small-inline">
                  Stars without their own link point to the full run on your clears.
                </span>
                <ul className="plain stack">{rest.map((s) => linkInput(s, false))}</ul>
              </details>
            )}

            {done.length > 0 && (
              <details>
                <summary className="muted">Already on your clears or waiting ({done.length})</summary>
                <ul className="plain">
                  {done.map((s) => (
                    <li key={s.star.id}>
                      <StarLine star={s.star} /> <span className="muted small-inline">· {s.state === "cleared" ? "cleared" : "waiting for a mod"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <label>
              <span>
                Date finished <span className="muted small-inline">(optional)</span>
              </span>
              <input type="date" value={achievedAt} onChange={(e) => setAchievedAt(e.target.value)} />
            </label>
            {!me!.player && <NewPlayerName value={newPlayerName} onChange={setNewPlayerName} />}
            <label>
              <span>
                Note for the mods <span className="muted small-inline">(optional)</span>
              </span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} />
            </label>
            {submit.isError && <p className="error">{submit.error.message}</p>}
            <div>
              <button type="submit" disabled={submit.isPending}>
                Submit {plural(open.length, "star")}
              </button>
            </div>
          </form>
        );
      }}
    </QueryView>
  );
}

import { LIST_SECTIONS, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../api";
import { RequireRole, useAuth } from "../auth";
import { QueryView } from "../components";
import { formatTier } from "../format";
import { HackPicker } from "../mod/HackPicker";
import { useEdit } from "../mod/useEdit";
import { allHacks, hackLabel, starMatcher } from "../starFilter";

export function SubmitPage() {
  return (
    <RequireRole role="user">
      <Submit />
    </RequireRole>
  );
}

type Kind = "clear" | "star";

function Submit() {
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("new") === "star" ? "star" : "clear";
  const setKind = (k: Kind) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (k === "star") next.set("new", "star");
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
      <h1>{kind === "clear" ? "Submit a clear" : "Submit a new star"}</h1>
      <div className="tabs">
        <button className={kind === "clear" ? "tab active" : "tab"} onClick={() => setKind("clear")}>
          Clear of a listed star
        </button>
        <button className={kind === "star" ? "tab active" : "tab"} onClick={() => setKind("star")}>
          New star
        </button>
      </div>
      {sent && (
        <p className="flash">
          Submitted {sent.kind === "star" ? "the new star " : ""}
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
      ) : (
        <NewStarForm onSent={(title) => setSent({ kind: "star", title })} />
      )}
    </div>
  );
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
  const [achievedAt, setAchievedAt] = useState("");
  const [note, setNote] = useState("");
  const [newPlayerName, setNewPlayerName] = useState(me!.displayName);

  const preselected = stars.data?.find((s) => s.slug === params.get("star"))?.id ?? null;
  const chosen = starId ?? preselected;
  const submit = useEdit(
    () =>
      api.submit({
        starId: chosen!,
        videoUrl: videoUrl.trim(),
        achievedAt: achievedAt || null,
        note: note.trim() || null,
        newPlayerName: me!.player ? null : newPlayerName.trim(),
      }),
    () => {
      const star = stars.data?.find((s) => s.id === chosen);
      onSent(star ? `${star.stage} – ${star.name}` : "your clear");
      setVideoUrl("");
      setAchievedAt("");
      setNote("");
      setStarId(null);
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
          <StarChooser list={list} chosen={chosen} onChoose={setStarId} />
          <label>
            Video link
            <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} required placeholder="https://youtu.be/…" />
            <span className="muted small-inline">The full clear, start to finish. YouTube, Twitch, Bilibili, etc.</span>
          </label>
          <label>
            <span>
              Date cleared <span className="muted small-inline">(optional)</span>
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
            <button type="submit" disabled={submit.isPending || !chosen}>
              Submit
            </button>
          </div>
        </form>
      )}
    </QueryView>
  );
}

/** The star dropdown, narrowed by a search box and a hack filter. Runs on the loaded list: no requests. */
function StarChooser({ list, chosen, onChoose }: { list: StarSummary[]; chosen: number | null; onChoose: (id: number | null) => void }) {
  const [search, setSearch] = useState("");
  const [hack, setHack] = useState("");
  const hackOptions = useMemo(() => allHacks(list), [list]);
  const filtering = search.trim() !== "" || hack !== "";
  const shown = useMemo(() => {
    if (!filtering) return list;
    const match = starMatcher(search, hack);
    // The picked star stays in the dropdown even when it no longer matches, so the choice isn't lost.
    return list.filter((s) => s.id === chosen || match(s));
  }, [list, filtering, search, hack, chosen]);
  const matchCount = useMemo(() => list.filter(starMatcher(search, hack)).length, [list, search, hack]);

  return (
    <div className="stack star-chooser">
      <span>Star</span>
      <div className="row list-filters">
        <input
          type="search"
          className="star-search"
          placeholder="Search stars…"
          aria-label="Search stars by stage or name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          // Enter picks the only match instead of submitting the form.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const matches = list.filter(starMatcher(search, hack));
            if (matches.length === 1) onChoose(matches[0]!.id);
          }}
        />
        <select aria-label="Filter by hack" value={hack} onChange={(e) => setHack(e.target.value)}>
          <option value="">All hacks</option>
          {hackOptions.map((h) => (
            <option key={h.id} value={h.abbreviation}>
              {hackLabel(h)}
            </option>
          ))}
        </select>
      </div>
      <select aria-label="Star" value={chosen ?? ""} onChange={(e) => onChoose(Number(e.target.value) || null)} required>
        <option value="">{filtering ? `${matchCount} matching star${matchCount === 1 ? "" : "s"}…` : "Pick a star…"}</option>
        {LIST_SECTIONS.map((section) => {
          const inSection = shown.filter((s) => s.position >= section.from && s.position <= section.to);
          if (!inSection.length) return null;
          return (
            <optgroup key={section.key} label={section.label}>
              {inSection.map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.position} {s.stage} – {s.name} ({formatTier(s.tier)})
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
      {filtering && matchCount === 0 && (
        <span className="muted small-inline">No star on the list matches. If it isn’t on the list yet, submit it as a new star.</span>
      )}
    </div>
  );
}

function NewStarForm({ onSent }: { onSent: (title: string) => void }) {
  const { me } = useAuth();
  const [stage, setStage] = useState("");
  const [name, setName] = useState("");
  const [tier, setTier] = useState("");
  const [hacks, setHacks] = useState<string[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [ownClear, setOwnClear] = useState(true);
  const [achievedAt, setAchievedAt] = useState("");
  const [note, setNote] = useState("");
  const [newPlayerName, setNewPlayerName] = useState(me!.displayName);

  const submit = useEdit(
    () =>
      api.submit({
        newStar: { stage: stage.trim(), name: name.trim(), tier: Number(tier), hacks, ownClear },
        videoUrl: videoUrl.trim(),
        achievedAt: ownClear ? achievedAt || null : null,
        note: note.trim() || null,
        newPlayerName: ownClear && !me!.player ? newPlayerName.trim() : null,
      }),
    () => {
      onSent(`${stage.trim()} – ${name.trim()}`);
      setStage("");
      setName("");
      setTier("");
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
      <label>
        Tier
        <input type="number" step="0.01" min={0} max={20} value={tier} onChange={(e) => setTier(e.target.value)} required placeholder="e.g. 6.5" />
        <span className="muted small-inline">Your best guess. A mod sets the final tier, which decides where it goes on the list.</span>
      </label>
      <label>
        Video link
        <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} required placeholder="https://youtu.be/…" />
        <span className="muted small-inline">A full clear of the star, start to finish.</span>
      </label>
      <label className="row">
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
        <button type="submit" disabled={submit.isPending || hacks.length === 0} title={hacks.length === 0 ? "Add the star's hack first" : undefined}>
          Submit star
        </button>
      </div>
    </form>
  );
}

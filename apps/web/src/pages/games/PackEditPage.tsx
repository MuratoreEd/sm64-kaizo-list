import { GAMES, type PackDetail, type PackInput, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../api";
import { rememberReturnPath, useAuth, useIsMod } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, plural, starTitle, tierName } from "../../format";
import { useEdit } from "../../mod/useEdit";
import { StarChooser } from "../../StarChooser";
import { tierStyle } from "../../tiers";

const LIMITS = GAMES.packs;

export function NewPackPage() {
  const { me, loading } = useAuth();
  const navigate = useNavigate();
  const create = useEdit(api.games.createPack, ({ slug }) => void navigate(`/games/packs/${slug}`));
  if (loading) return <p className="muted">Loading…</p>;
  return (
    <>
      <p className="muted">
        <Link to="/games/packs">← Star packs</Link>
      </p>
      <h1>Make a pack</h1>
      {!me ? (
        <p>
          <Link to="/login" onClick={() => rememberReturnPath("/games/packs/new")}>
            Log in
          </Link>{" "}
          to make a pack.
        </p>
      ) : !me.player ? (
        <p>You need at least one clear on the list to make a pack.</p>
      ) : (
        <>
          <p className="event-intro">
            Pick {LIMITS.minStars} to {LIMITS.maxStars} stars that belong together. It’s saved as a draft that only you and the mods can see, until you publish it.
          </p>
          <PackForm initial={{ title: "", description: null, stars: [] }} submit="Save draft" busy={create.isPending} error={create.error} onSubmit={(input) => create.mutate(input)} back="/games/packs" />
        </>
      )}
    </>
  );
}

export function EditPackPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["games", "pack", slug], queryFn: () => api.games.pack(slug), retry: false });
  return (
    <>
      <p className="muted">
        <Link to={`/games/packs/${slug}`}>← Back to the pack</Link>
      </p>
      <h1>Edit pack</h1>
      <QueryView query={query}>{(pack) => <EditPack key={pack.id} pack={pack} />}</QueryView>
    </>
  );
}

function EditPack({ pack }: { pack: PackDetail }) {
  const navigate = useNavigate();
  const isMod = useIsMod();
  const save = useEdit((input: PackInput) => api.games.updatePack(pack.id, input), ({ slug }) => void navigate(`/games/packs/${slug}`));
  if (!pack.mine && !isMod) return <p>Only its author can edit this pack.</p>;
  if (pack.status === "hidden" && !isMod) return <p>A mod has hidden this pack, so it can’t be changed.</p>;
  const fixed = pack.featured && !isMod;
  return (
    <>
      {fixed && <p className="muted">This pack is featured, so only a mod can add or remove stars. You can still change the rest.</p>}
      <PackForm
        initial={{ title: pack.title, description: pack.description, stars: pack.stars.map((starId) => ({ starId, note: pack.notes[starId] ?? null })) }}
        fixedStars={fixed}
        submit="Save"
        busy={save.isPending}
        error={save.error}
        onSubmit={(input) => save.mutate(input)}
        back={`/games/packs/${pack.slug}`}
      />
    </>
  );
}

function PackForm(props: {
  initial: PackInput;
  /** Stars can be put in another order, but not added or removed. */
  fixedStars?: boolean;
  submit: string;
  busy: boolean;
  error: Error | null;
  onSubmit: (input: PackInput) => void;
  back: string;
}) {
  const query = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const [title, setTitle] = useState(props.initial.title);
  const [description, setDescription] = useState(props.initial.description ?? "");
  const [stars, setStars] = useState(props.initial.stars);
  const move = (i: number, by: number) => {
    const next = [...stars];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setStars(next);
  };
  return (
    <QueryView query={query}>
      {(list) => {
        const byId = new Map<number, StarSummary>(list.map((s) => [s.id, s]));
        const free = list.filter((s) => !stars.some((p) => p.starId === s.id));
        return (
          <form
            className="stack edit-form pack-form"
            onSubmit={(e) => {
              e.preventDefault();
              props.onSubmit({ title, description: description.trim() || null, stars });
            }}
          >
            <label>
              Title
              <input value={title} maxLength={LIMITS.titleLength} required onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              Description (optional)
              <textarea value={description} maxLength={LIMITS.descriptionLength} rows={2} onChange={(e) => setDescription(e.target.value)} />
            </label>
            {!props.fixedStars && (
              <p className="muted" role="status">
                {stars.length === 0 ? "Search for a star and pick it to add it." : `${plural(stars.length, "star")} added. They’re listed below the search.`}
              </p>
            )}
            {!props.fixedStars &&
              (stars.length < LIMITS.maxStars ? (
                <StarChooser list={free} chosen={null} onChoose={(id) => id !== null && setStars([...stars, { starId: id, note: null }])} />
              ) : (
                <p className="muted">That’s {LIMITS.maxStars} stars, the most a pack can have.</p>
              ))}
            <h2>{plural(stars.length, "star")} in the pack</h2>
            {stars.length === 0 ? (
              <p className="muted">None yet.</p>
            ) : (
              <ol className="plain pack-edit">
                {stars.map(({ starId, note }, i) => {
                  const star = byId.get(starId);
                  if (!star) return null;
                  const name = starTitle(star);
                  return (
                    <li key={starId} style={tierStyle(star.tier)}>
                      <span className="tier-num" title={tierName(star.tier)}>
                        {formatTier(star.tier)}
                      </span>
                      <span className="pack-edit-name">{name}</span>
                      <input
                        value={note ?? ""}
                        maxLength={LIMITS.noteLength}
                        placeholder="Note (optional)"
                        aria-label={`Note for ${name}`}
                        onChange={(e) => setStars(stars.map((s) => (s.starId === starId ? { starId, note: e.target.value || null } : s)))}
                      />
                      <span className="row pack-edit-buttons">
                        <button type="button" className="secondary small" disabled={i === 0} aria-label={`Move ${name} up`} onClick={() => move(i, -1)}>
                          ↑
                        </button>
                        <button type="button" className="secondary small" disabled={i === stars.length - 1} aria-label={`Move ${name} down`} onClick={() => move(i, 1)}>
                          ↓
                        </button>
                        {!props.fixedStars && (
                          <button type="button" className="secondary small" aria-label={`Remove ${name}`} onClick={() => setStars(stars.filter((s) => s.starId !== starId))}>
                            Remove
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
            <div className="row">
              <button disabled={props.busy || !title.trim()}>{props.submit}</button>
              <Link className="button secondary" to={props.back}>
                Cancel
              </Link>
            </div>
            {props.error && (
              <p className="error" role="alert">
                {props.error.message}
              </p>
            )}
          </form>
        );
      }}
    </QueryView>
  );
}

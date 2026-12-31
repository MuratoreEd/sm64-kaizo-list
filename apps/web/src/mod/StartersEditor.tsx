import { GAMES, type StarSummary, type StarterStar } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { starTitle } from "../format";
import { StarChooser } from "../StarChooser";
import { useEdit } from "./useEdit";

type Row = Pick<StarterStar, "id" | "slug" | "stage" | "name"> & { howTo: string; hasDownload: boolean | null };

/** Mods: the First Steps stars, in order, with how to reach each one. Nothing changes until Save. */
export function StartersEditor({ stars }: { stars: StarterStar[] }) {
  const [rows, setRows] = useState<Row[]>(() => stars.map((s) => ({ id: s.id, slug: s.slug, stage: s.stage, name: s.name, howTo: s.howTo ?? "", hasDownload: s.downloads.length > 0 })));
  const [changed, setChanged] = useState(false);
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const archived = useQuery({ queryKey: ["archived-stars"], queryFn: api.mod.archivedStars });
  const save = useEdit(() => api.mod.setStarters(rows.map((r) => ({ starId: r.id, howTo: r.howTo.trim() || null }))), () => setChanged(false));
  const change = (next: Row[]) => {
    setRows(next);
    setChanged(true);
  };
  const move = (i: number, by: number) => {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    change(next);
  };
  // Archived stars first: that's where most starter stars come from.
  const choices: StarSummary[] = [
    ...(archived.data ?? []).map((s) => ({ ...s, legacyTier: null, hacks: [], clearCount: 0, points: null, tierLocked: false, anchor: false })),
    ...(list.data ?? []),
  ].filter((s) => !rows.some((r) => r.id === s.id));

  return (
    <form
      className="stack edit-form pack-form starters-form"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined);
      }}
    >
      {rows.length === 0 ? (
        <p className="muted">None yet, so First Steps isn’t shown to anyone. Search for a star to add it, archived ones too.</p>
      ) : (
        <ol className="plain pack-edit">
          {rows.map((r, i) => {
            const name = starTitle(r);
            return (
              <li key={r.id}>
                <span>
                  {i + 1}. <Link to={`/stars/${r.slug}`}>{name}</Link>
                  {r.hasDownload === false && <span className="muted small-inline"> · no download link</span>}
                </span>
                <input
                  value={r.howTo}
                  maxLength={GAMES.firstSteps.howToLength}
                  placeholder="How to get there"
                  aria-label={`How to get to ${name}`}
                  onChange={(e) => change(rows.map((x) => (x.id === r.id ? { ...x, howTo: e.target.value } : x)))}
                />
                <span className="row pack-edit-buttons">
                  <button type="button" className="secondary small" disabled={i === 0} aria-label={`Move ${name} up`} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button type="button" className="secondary small" disabled={i === rows.length - 1} aria-label={`Move ${name} down`} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  <button type="button" className="secondary small" aria-label={`Remove ${name}`} onClick={() => change(rows.filter((x) => x.id !== r.id))}>
                    Remove
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {rows.length < GAMES.firstSteps.maxStarters && (
        <StarChooser
          list={choices}
          chosen={null}
          onChoose={(id) => {
            const star = choices.find((s) => s.id === id);
            if (star) change([...rows, { id: star.id, slug: star.slug, stage: star.stage, name: star.name, howTo: "", hasDownload: null }]);
          }}
        />
      )}
      <div className="row">
        <button disabled={!changed || save.isPending}>Save</button>
        {changed && <span className="muted small-inline">Not saved yet.</span>}
      </div>
      {save.isError && (
        <p className="error" role="alert">
          {save.error.message}
        </p>
      )}
    </form>
  );
}

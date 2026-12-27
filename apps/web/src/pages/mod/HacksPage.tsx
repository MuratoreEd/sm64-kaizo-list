import type { HackDetail, HeaderImage } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, plural, tierName } from "../../format";
import { useEdit } from "../../mod/useEdit";
import { tierStyle } from "../../tiers";

export function HacksPage() {
  return (
    <RequireRole role="mod">
      <Hacks />
    </RequireRole>
  );
}

const matches = (h: HackDetail, q: string) => `${h.abbreviation} ${h.name ?? ""} ${h.creators ?? ""}`.toLowerCase().includes(q.trim().toLowerCase());

type Show = "all" | "gaps" | "empty";
const SHOW: Record<Show, { label: string; test: (h: HackDetail) => boolean }> = {
  all: { label: "All", test: () => true },
  gaps: { label: "Missing info", test: (h) => !h.name || !h.url },
  empty: { label: "No stars", test: (h) => h.starCount === 0 },
};
type Sort = "name" | "tier" | "stars";

/** What a hack's row shows besides its details: its hardest star's tier and a picture of one of its levels. */
interface Look {
  tier: number | null;
  picture: HeaderImage | null;
}
const NO_LOOK: Look = { tier: null, picture: null };

/** Each hack's look, by id. The picture is of its hardest level that has one. */
function useLooks(): Map<number, Look> {
  const levels = useQuery({ queryKey: ["mod-levels"], queryFn: api.mod.levels });
  return useMemo(() => {
    const looks = new Map<number, Look & { pictureTier: number }>();
    for (const level of levels.data ?? []) {
      const tier = level.stars[0]?.tier ?? 0;
      for (const { id } of level.hacks) {
        const look = looks.get(id) ?? { tier: null, picture: null, pictureTier: -1 };
        if (tier > (look.tier ?? 0)) look.tier = tier;
        if (level.header && tier > look.pictureTier) {
          look.picture = level.header;
          look.pictureTier = tier;
        }
        looks.set(id, look);
      }
    }
    return looks;
  }, [levels.data]);
}

function Hacks() {
  const query = useQuery({ queryKey: ["hacks"], queryFn: api.hacks });
  const looks = useLooks();
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [sort, setSort] = useState<Sort>("name");
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  // Kept here because the merged or removed hack's row is gone by the time there's something to say.
  const [done, setDone] = useState<string | null>(null);

  const found = (query.data ?? []).filter((h) => matches(h, search));
  const shown = found.filter(SHOW[show].test);
  const tierOf = (h: HackDetail) => looks.get(h.id)?.tier ?? 0;
  if (sort === "tier") shown.sort((a, b) => tierOf(b) - tierOf(a));
  if (sort === "stars") shown.sort((a, b) => b.starCount - a.starCount);

  return (
    <>
      <p className="muted">
        <Link to="/mod">← Mod tools</Link>
      </p>
      <div className="row spread hacks-head">
        <h1>Hacks</h1>
        {!adding && <button onClick={() => setAdding(true)}>Add a hack</button>}
      </div>
      <p className="muted">Pick a hack to edit, merge or remove it.</p>
      {adding && (
        <section className="card">
          <h2>Add a hack</h2>
          <HackForm
            submitLabel="Add hack"
            onSave={api.mod.createHack}
            onSaved={(v) => {
              setAdding(false);
              setDone(`Added ${v.abbreviation}.`);
            }}
            onCancel={() => setAdding(false)}
          />
        </section>
      )}
      {done && (
        <p className="flash" role="status">
          {done}
        </p>
      )}
      <div className="tabs">
        {(Object.keys(SHOW) as Show[]).map((s) => (
          <button key={s} className={s === show ? "tab active" : "tab"} aria-pressed={s === show} onClick={() => setShow(s)}>
            {SHOW[s].label} <span className="tab-count">{query.data ? found.filter(SHOW[s].test).length : ""}</span>
          </button>
        ))}
      </div>
      <div className="row list-filters">
        <input
          type="search"
          className="star-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search hacks or creators…"
          aria-label="Search hacks by abbreviation, name or creator"
        />
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort hacks">
          <option value="name">A to Z</option>
          <option value="tier">Hardest first</option>
          <option value="stars">Most stars first</option>
        </select>
      </div>
      <QueryView query={query}>
        {(hacks) =>
          shown.length === 0 ? (
            <p className="muted">No hacks match.</p>
          ) : (
            <ul className="plain hacks">
              {shown.map((h) => (
                <HackRow
                  key={h.id}
                  hack={h}
                  hacks={hacks}
                  look={looks.get(h.id) ?? NO_LOOK}
                  open={openId === h.id}
                  onToggle={() => setOpenId(openId === h.id ? null : h.id)}
                  onDone={(message) => {
                    setOpenId(null);
                    setDone(message);
                  }}
                />
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}

interface RowProps {
  hack: HackDetail;
  hacks: HackDetail[];
  look: Look;
  open: boolean;
  onToggle: () => void;
  onDone: (message: string) => void;
}

function HackRow({ hack, hacks, look, open, onToggle, onDone }: RowProps) {
  const [broken, setBroken] = useState(false);
  return (
    <li className={open ? "open" : undefined} style={look.tier === null ? undefined : tierStyle(look.tier)}>
      <div className="hack-line">
        <span className={look.picture && !broken ? "hack-tile has-picture" : "hack-tile"}>
          {look.picture && !broken && (
            <img
              src={look.picture.url}
              alt=""
              loading="lazy"
              decoding="async"
              style={{ objectPosition: `${look.picture.focusX}% ${look.picture.focusY}%` }}
              onError={() => setBroken(true)}
            />
          )}
          {/* Covers the whole row (see .hack-open::after); the download link sits above it. */}
          <button className="hack-open" aria-expanded={open} onClick={onToggle}>
            {hack.abbreviation}
          </button>
        </span>
        <span className="hack-title">
          <span className={hack.name ? "hack-name" : "hack-name muted"}>{hack.name ?? "No name yet"}</span>
          {hack.creators && <span className="hack-by">{hack.creators}</span>}
        </span>
        <span className="hack-facts">
          {look.tier !== null && (
            <span className="tier-chip" title={`Hardest star: ${tierName(look.tier)}`}>
              {formatTier(look.tier)}
            </span>
          )}
          <span className="hack-stars" title={hack.archivedStarCount ? `Plus ${hack.archivedStarCount} archived` : undefined}>
            {hack.starCount ? plural(hack.starCount, "star") : "no stars"}
          </span>
          {hack.url ? (
            <a href={hack.url} aria-label={`Download page for ${hack.abbreviation}`}>
              Download
            </a>
          ) : (
            <span className="muted">No link</span>
          )}
        </span>
      </div>
      {open && <HackPanel hack={hack} hacks={hacks} onClose={onToggle} onDone={onDone} />}
    </li>
  );
}

/** An open row's tools: its details to edit, with merging and removing behind their own step. */
function HackPanel({ hack, hacks, onClose, onDone }: { hack: HackDetail; hacks: HackDetail[]; onClose: () => void; onDone: (message: string) => void }) {
  const [mode, setMode] = useState<"edit" | "merge" | "remove">("edit");
  const back = () => setMode("edit");
  const remove = useEdit(
    () => api.mod.deleteHack(hack.id),
    () => onDone(`Removed ${hack.abbreviation}. You can undo this from History.`),
  );
  return (
    <div className="hack-panel">
      {mode === "edit" && (
        <HackForm hack={hack} submitLabel="Save" onSave={(v) => api.mod.updateHack(hack.id, v)} onSaved={(v) => onDone(`Saved ${v.abbreviation}.`)} onCancel={onClose}>
          <button type="button" className="secondary" onClick={() => setMode("merge")}>
            Merge…
          </button>
          <button type="button" className="secondary" onClick={() => setMode("remove")}>
            Remove…
          </button>
        </HackForm>
      )}
      {mode === "merge" && <MergeHack hack={hack} hacks={hacks} onDone={onDone} onCancel={back} />}
      {mode === "remove" && (
        <div className="stack">
          {hack.starCount > 0 ? (
            <span>
              {hack.abbreviation} still has {plural(hack.starCount, "star")} on the list. Merge it into another hack, or change or archive{" "}
              {hack.starCount === 1 ? "that star" : "those stars"} first.
            </span>
          ) : (
            <span>
              Remove <strong>{hack.abbreviation}</strong>?
              {hack.archivedStarCount > 0 && ` Its ${plural(hack.archivedStarCount, "archived star")} will no longer be in this hack.`} You can
              undo this from History.
            </span>
          )}
          <div className="row">
            {hack.starCount > 0 ? (
              <button onClick={() => setMode("merge")}>Merge…</button>
            ) : (
              <button className="danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>
                Remove hack
              </button>
            )}
            <button className="secondary" onClick={back}>
              Back
            </button>
          </div>
          {remove.isError && <p className="error">{remove.error.message}</p>}
        </div>
      )}
    </div>
  );
}

/** Pick the hack to keep, then merge this one into it. */
function MergeHack({
  hack,
  hacks,
  onDone,
  onCancel,
}: {
  hack: HackDetail;
  hacks: HackDetail[];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<HackDetail | null>(null);
  const merge = useEdit(
    () => api.mod.mergeHack(hack.id, target!.id),
    (r) =>
      onDone(
        `Merged ${hack.abbreviation} into ${r.abbreviation} (${plural(r.movedStars, "star")}).` +
          (r.duplicates.length ? ` Now listed twice, so archive one of each: ${r.duplicates.join("; ")}.` : ""),
      ),
  );
  const found = search.trim() ? hacks.filter((h) => h.id !== hack.id && matches(h, search)) : [];
  return (
    <div className="stack">
      {target ? (
        <>
          <span>
            Merge <strong>{hack.abbreviation}</strong> into <strong>{target.abbreviation}</strong>
            {target.name && ` (${target.name})`}?
          </span>
          <span className="muted small-inline">
            {hack.starCount + hack.archivedStarCount > 0 && `${plural(hack.starCount + hack.archivedStarCount, "star")} will move to ${target.abbreviation}. `}
            {target.abbreviation} keeps its own name, creators and link, and takes {hack.abbreviation}’s for any it’s missing. Then{" "}
            {hack.abbreviation} is removed. You can undo this from History.
          </span>
        </>
      ) : (
        <div className="picker">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search for the hack to keep…"
            aria-label={`Hack to merge ${hack.abbreviation} into`}
            autoFocus
          />
          {search.trim() && (
            <ul className="picker-results">
              {found.slice(0, 20).map((h) => (
                <li key={h.id}>
                  <button className="link-button" onClick={() => setTarget(h)}>
                    {h.abbreviation}
                  </button>
                  {h.name && ` · ${h.name}`}
                  <span className="muted"> · {plural(h.starCount, "star")}</span>
                </li>
              ))}
              {!found.length && <li className="muted">No other hack matches</li>}
            </ul>
          )}
        </div>
      )}
      <div className="row">
        {target && (
          <>
            <button className="danger" disabled={merge.isPending} onClick={() => merge.mutate(undefined)}>
              Merge
            </button>
            <button className="secondary" onClick={() => setTarget(null)}>
              Pick another
            </button>
          </>
        )}
        <button className="secondary" onClick={onCancel}>
          Back
        </button>
      </div>
      {merge.isError && <p className="error">{merge.error.message}</p>}
    </div>
  );
}

type HackFields = { abbreviation: string; name: string; creators: string; url: string };

const FIELDS: { key: keyof HackFields; label: string; max: number; placeholder?: string }[] = [
  { key: "abbreviation", label: "Abbreviation", max: 30 },
  { key: "name", label: "Full name", max: 150 },
  { key: "creators", label: "Creators", max: 300 },
  { key: "url", label: "Download link", max: 500, placeholder: "https://romhacking.com/hack/…" },
];

/** Details of a new or existing hack. `children` are extra buttons, at the far end of the row. */
function HackForm({
  hack,
  submitLabel,
  onSave,
  onSaved,
  onCancel,
  children,
}: {
  hack?: HackDetail;
  submitLabel: string;
  onSave: (v: HackFields) => Promise<unknown>;
  onSaved: (v: HackFields) => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const [values, setValues] = useState<HackFields>({
    abbreviation: hack?.abbreviation ?? "",
    name: hack?.name ?? "",
    creators: hack?.creators ?? "",
    url: hack?.url ?? "",
  });
  const save = useEdit(onSave, (_, v) => onSaved(v));
  return (
    <form
      className="stack edit-form"
      onSubmit={(e) => {
        e.preventDefault();
        // Empty strings clear a field (the API treats "" as no value).
        save.mutate(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()])) as HackFields);
      }}
    >
      <div className="hack-fields">
        {FIELDS.map(({ key, label, max, placeholder }) => (
          <label key={key}>
            {label}
            <input
              type={key === "url" ? "url" : "text"}
              value={values[key]}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
              maxLength={max}
              placeholder={placeholder}
              required={key === "abbreviation"}
            />
          </label>
        ))}
      </div>
      {save.isError && <p className="error">{save.error.message}</p>}
      <div className="row spread">
        <span className="row">
          <button type="submit" disabled={save.isPending}>
            {submitLabel}
          </button>
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        </span>
        {children && <span className="row">{children}</span>}
      </div>
    </form>
  );
}

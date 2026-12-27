import type { HackDetail } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { useEdit } from "../../mod/useEdit";

export function HacksPage() {
  return (
    <RequireRole role="mod">
      <Hacks />
    </RequireRole>
  );
}

const matches = (h: HackDetail, q: string) => `${h.abbreviation} ${h.name ?? ""} ${h.creators ?? ""}`.toLowerCase().includes(q.trim().toLowerCase());
const plural = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;

function Hacks() {
  const query = useQuery({ queryKey: ["hacks"], queryFn: api.hacks });
  const [search, setSearch] = useState("");
  const [gapsOnly, setGapsOnly] = useState(false);
  // Kept here because the merged or removed hack's row is gone by the time there's something to say.
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      <h1>Hacks</h1>
      <p className="muted">The full name shows on star pages; the abbreviation shows on the list. Removing and merging can be reverted from History.</p>
      {done && (
        <p className="flash" role="status">
          {done}
        </p>
      )}
      <QueryView query={query}>
        {(hacks) => {
          const shown = hacks.filter((h) => matches(h, search) && (!gapsOnly || !h.name || !h.url));
          return (
            <>
              <input
                type="search"
                className="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by abbreviation, name or creator…"
                aria-label="Search hacks"
              />
              <div className="row spread hack-tools">
                <label className="check">
                  <input type="checkbox" checked={gapsOnly} onChange={(e) => setGapsOnly(e.target.checked)} />
                  Only hacks missing a name or link
                </label>
                <span className="muted">{plural(shown.length, "hack")}</span>
              </div>
              <ul className="plain stack">
                {shown.map((h) => (
                  <HackRow key={h.id} hack={h} hacks={hacks} onDone={setDone} />
                ))}
              </ul>
            </>
          );
        }}
      </QueryView>
      <h2>Add a hack</h2>
      <HackForm submitLabel="Add hack" onSave={api.mod.createHack} />
    </>
  );
}

function HackRow({ hack, hacks, onDone }: { hack: HackDetail; hacks: HackDetail[]; onDone: (message: string) => void }) {
  const [open, setOpen] = useState<"edit" | "merge" | "remove" | null>(null);
  const close = () => setOpen(null);
  const remove = useEdit(
    () => api.mod.deleteHack(hack.id),
    () => onDone(`Removed ${hack.abbreviation}.`),
  );
  if (open === "edit")
    return (
      <li>
        <HackForm hack={hack} submitLabel="Save" onSave={(v) => api.mod.updateHack(hack.id, v)} onDone={close} />
      </li>
    );
  return (
    <li className="card stack hack-row">
      <div className="row spread">
        <span>
          <strong>{hack.abbreviation}</strong> {hack.name && <>· {hack.name}</>}
          {hack.creators && <span className="muted"> · by {hack.creators}</span>}
          {hack.url && (
            <>
              {" "}
              · <a href={hack.url}>link</a>
            </>
          )}
          <span className="muted">
            {" "}
            · {plural(hack.starCount, "star")}
            {hack.archivedStarCount > 0 && ` (+${hack.archivedStarCount} archived)`}
          </span>
        </span>
        {!open && (
          <span className="row">
            <button className="secondary small" onClick={() => setOpen("edit")}>
              Edit
            </button>
            <button className="secondary small" onClick={() => setOpen("merge")}>
              Merge…
            </button>
            <button className="secondary small" onClick={() => setOpen("remove")}>
              Remove…
            </button>
          </span>
        )}
      </div>
      {open === "merge" && <MergeHack hack={hack} hacks={hacks} onDone={onDone} onCancel={close} />}
      {open === "remove" &&
        (hack.starCount > 0 ? (
          <div className="row">
            <span>
              {hack.abbreviation} still has {plural(hack.starCount, "star")} on the list. Merge it into another hack, or change or archive{" "}
              {hack.starCount === 1 ? "that star" : "those stars"} first.
            </span>
            <button onClick={() => setOpen("merge")}>Merge…</button>
            <button className="secondary" onClick={close}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="row">
            <span>
              Remove <strong>{hack.abbreviation}</strong>?
              {hack.archivedStarCount > 0 &&
                ` Its ${plural(hack.archivedStarCount, "archived star")} will no longer be in this hack.`}
            </span>
            <button className="danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>
              Remove hack
            </button>
            <button className="secondary" onClick={close}>
              Cancel
            </button>
          </div>
        ))}
      {remove.isError && <p className="error">{remove.error.message}</p>}
    </li>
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
            {hack.abbreviation} is removed.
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
          Cancel
        </button>
      </div>
      {merge.isError && <p className="error">{merge.error.message}</p>}
    </div>
  );
}

type HackFields = { abbreviation: string; name: string | undefined; creators: string | undefined; url: string | undefined };

function HackForm({
  hack,
  submitLabel,
  onSave,
  onDone,
}: {
  hack?: HackDetail;
  submitLabel: string;
  onSave: (v: HackFields) => Promise<unknown>;
  onDone?: () => void;
}) {
  const [abbreviation, setAbbreviation] = useState(hack?.abbreviation ?? "");
  const [name, setName] = useState(hack?.name ?? "");
  const [creators, setCreators] = useState(hack?.creators ?? "");
  const [url, setUrl] = useState(hack?.url ?? "");
  const save = useEdit(onSave, () => {
    if (!hack) [setAbbreviation, setName, setCreators, setUrl].forEach((set) => set(""));
    onDone?.();
  });
  return (
    <form
      className="card stack edit-form"
      onSubmit={(e) => {
        e.preventDefault();
        // Empty strings clear a field (the API treats "" as no value).
        save.mutate({ abbreviation: abbreviation.trim(), name: name.trim(), creators: creators.trim(), url: url.trim() });
      }}
    >
      <div className="row">
        <input value={abbreviation} onChange={(e) => setAbbreviation(e.target.value)} placeholder="Abbreviation" maxLength={30} required />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" maxLength={150} />
      </div>
      <div className="row">
        <input value={creators} onChange={(e) => setCreators(e.target.value)} placeholder="Creator(s)" maxLength={300} />
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link (e.g. romhacking.com page)" />
      </div>
      {save.isError && <p className="error">{save.error.message}</p>}
      <div className="row">
        <button type="submit" disabled={save.isPending}>
          {submitLabel}
        </button>
        {onDone && (
          <button type="button" className="secondary" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

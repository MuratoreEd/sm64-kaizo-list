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

function Hacks() {
  const query = useQuery({ queryKey: ["hacks"], queryFn: api.hacks });
  return (
    <>
      <h1>Hacks</h1>
      <p className="muted">The full name shows on star pages; the abbreviation shows on the list.</p>
      <QueryView query={query}>
        {(hacks) => (
          <ul className="plain stack">
            {hacks.map((h) => (
              <HackRow key={h.id} hack={h} />
            ))}
          </ul>
        )}
      </QueryView>
      <h2>Add a hack</h2>
      <HackForm submitLabel="Add hack" onSave={api.mod.createHack} />
    </>
  );
}

function HackRow({ hack }: { hack: HackDetail }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li>
        <HackForm hack={hack} submitLabel="Save" onSave={(v) => api.mod.updateHack(hack.id, v)} onDone={() => setEditing(false)} />
      </li>
    );
  return (
    <li className="card row spread">
      <span>
        <strong>{hack.abbreviation}</strong> {hack.name && <>· {hack.name}</>}
        {hack.creators && <span className="muted"> · by {hack.creators}</span>}
        {hack.url && (
          <>
            {" "}
            · <a href={hack.url}>link</a>
          </>
        )}
        <span className="muted"> · {hack.starCount} star{hack.starCount === 1 ? "" : "s"}</span>
      </span>
      <button className="secondary" onClick={() => setEditing(true)}>
        Edit
      </button>
    </li>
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

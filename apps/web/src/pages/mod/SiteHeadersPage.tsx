import { SITE_HEADER_SLOTS, type HeaderImage, type SiteHeaderSlot } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { heroStyle } from "../../headers";
import { HeaderImageEditor } from "../../mod/HeaderImageEditor";
import { useEdit } from "../../mod/useEdit";

export function SiteHeadersPage() {
  return (
    <RequireRole role="mod">
      <SiteHeaders />
    </RequireRole>
  );
}

function SiteHeaders() {
  const query = useQuery({ queryKey: ["site-headers"], queryFn: api.siteHeaders });
  return (
    <>
      <p className="muted">
        <Link to="/mod">← Mod tools</Link>
      </p>
      <h1>Header images</h1>
      <p className="muted">
        The pictures behind the big titles on the list and the leaderboard. Star pages and the slideshow behind the whole site use the
        levels’ pictures, set on <Link to="/mod/levels">Level headers</Link>.
      </p>
      <QueryView query={query}>
        {(headers) => (
          <ul className="plain stack">
            {SITE_HEADER_SLOTS.map((s) => (
              <SlotCard key={s.key} slot={s.key} label={s.label} current={headers[s.key] ?? null} />
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}

function SlotCard({ slot, label, current }: { slot: SiteHeaderSlot; label: string; current: HeaderImage | null }) {
  const [editing, setEditing] = useState(false);
  const save = useEdit(api.mod.setSiteHeader.bind(null, slot), () => setEditing(false));
  return (
    <li className="card">
      <div className="row spread">
        <h2>{label}</h2>
        {!editing && (
          <button className="secondary" onClick={() => setEditing(true)}>
            {current ? "Change" : "Add image"}
          </button>
        )}
      </div>
      {editing ? (
        <HeaderImageEditor current={current} pending={save.isPending} error={save.error} onSave={(i) => save.mutate(i)} onCancel={() => setEditing(false)} />
      ) : current ? (
        <div className="preview wide" style={heroStyle(current)} />
      ) : (
        <p className="muted">Using the built-in picture.</p>
      )}
    </li>
  );
}

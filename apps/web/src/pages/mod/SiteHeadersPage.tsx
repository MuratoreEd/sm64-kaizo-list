import { SITE_HEADER_SLOTS, type BackgroundSlide, type HeaderImage, type HeaderImageInput, type SiteHeaderSlot } from "@kaizo/shared";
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
        The pictures behind the big titles on the list and the leaderboard, and the slideshow behind the whole site. Star pages use their level’s picture, set on <Link to="/mod/levels">Level headers</Link>.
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
      <Slideshow />
    </>
  );
}

/** The pictures that fade one into the next behind the whole site. */
function Slideshow() {
  const query = useQuery({ queryKey: ["backgrounds"], queryFn: api.backgrounds });
  const [adding, setAdding] = useState(false);
  return (
    <section className="slideshow-admin">
      <div className="row spread">
        <h2>Background slideshow</h2>
        {!adding && <button onClick={() => setAdding(true)}>+ Add picture</button>}
      </div>
      <p className="muted">
        Pictures of courses that fade from one to the next behind the whole site, dimmed so the list stays readable. Each shows for about
        12 seconds, in this order. With none, the site uses its plain texture.
      </p>
      {adding && (
        <div className="card">
          <SlideEditor slide={null} onDone={() => setAdding(false)} />
        </div>
      )}
      <QueryView query={query}>
        {(slides) => (
          <ul className="plain stack">
            {slides.map((s, i) => (
              <SlideCard key={s.id} slide={s} first={i === 0} last={i === slides.length - 1} />
            ))}
          </ul>
        )}
      </QueryView>
    </section>
  );
}

function SlideCard({ slide, first, last }: { slide: BackgroundSlide; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const move = useEdit((direction: "up" | "down") => api.mod.moveBackground(slide.id, direction));
  const remove = useEdit(() => api.mod.removeBackground(slide.id));
  const busy = move.isPending || remove.isPending;
  return (
    <li className="card">
      {editing ? (
        <SlideEditor slide={slide} onDone={() => setEditing(false)} />
      ) : (
        <div className="slide-row">
          <div className="preview screen" style={heroStyle(slide.image)} />
          <div className="stack">
            <strong>{slide.caption ?? <span className="muted">No caption</span>}</strong>
            <span className="row">
              <button className="secondary tiny" disabled={first || busy} onClick={() => move.mutate("up")} aria-label="Show earlier">
                ▲
              </button>
              <button className="secondary tiny" disabled={last || busy} onClick={() => move.mutate("down")} aria-label="Show later">
                ▼
              </button>
              <button className="secondary" disabled={busy} onClick={() => setEditing(true)}>
                Edit
              </button>
              <button className="secondary" disabled={busy} onClick={() => remove.mutate(undefined)}>
                Remove
              </button>
            </span>
            {(move.error || remove.error) && <p className="error">{(move.error ?? remove.error)!.message}</p>}
          </div>
        </div>
      )}
    </li>
  );
}

function SlideEditor({ slide, onDone }: { slide: BackgroundSlide | null; onDone: () => void }) {
  const [caption, setCaption] = useState(slide?.caption ?? "");
  const save = useEdit((input: HeaderImageInput): Promise<unknown> => {
    const body = { imageId: input.imageId!, focusX: input.focusX, focusY: input.focusY, caption: caption.trim() || null };
    return slide ? api.mod.updateBackground(slide.id, body) : api.mod.addBackground(body);
  }, onDone);
  return (
    <HeaderImageEditor
      current={slide?.image ?? null}
      shape="screen"
      canRemove={false}
      saveLabel={slide ? "Save picture" : "Add to slideshow"}
      extraChanged={caption.trim() !== (slide?.caption ?? "")}
      pending={save.isPending}
      error={save.error}
      onSave={(i) => save.mutate(i)}
      onCancel={onDone}
    >
      <label className="field">
        Caption <span className="muted">(optional, e.g. the course and hack)</span>
        <input value={caption} maxLength={120} onChange={(e) => setCaption(e.target.value)} placeholder="Bowser's Castle, Two Worlds Drawn Eternal" />
      </label>
    </HeaderImageEditor>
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

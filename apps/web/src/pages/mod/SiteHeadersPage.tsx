import {
  groupPages,
  pageHeaderSlot,
  pageLabel,
  SITE_HEADER_SLOTS,
  tierHeaderSlot,
  tierLabel,
  type HeaderImage,
  type HeaderImageInput,
  type SiteHeaderSlot,
} from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { heroStyle } from "../../headers";
import { HeaderImageEditor } from "../../mod/HeaderImageEditor";
import { useEdit } from "../../mod/useEdit";
import { formatHacks, plural } from "../../format";
import { tierCounts } from "../ListPage";

export function SiteHeadersPage() {
  return (
    <RequireRole role="mod">
      <SiteHeaders />
    </RequireRole>
  );
}

function SiteHeaders() {
  const query = useQuery({ queryKey: ["site-headers"], queryFn: api.siteHeaders });
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const pages = useMemo(() => groupPages(tierCounts(stars.data ?? [])), [stars.data]);

  // Arriving from a list page's "Page header" link (#page-22) scrolls to that page's card.
  const { hash } = useLocation();
  const ready = !!query.data && pages.length > 0;
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [ready, hash]);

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
          <>
            <ul className="plain stack">
              {SITE_HEADER_SLOTS.map((s) => (
                <SlotCard key={s.key} slot={s.key} title={<h2>{s.label}</h2>} current={headers[s.key] ?? null} />
              ))}
            </ul>
            <h2>List pages</h2>
            <p className="muted">
              Each page of the list can have its own picture; pages without one use the List picture above. A picture belongs to a tier,
              not a page, so it stays put when votes regroup the pages: a page shows the one on its hardest tier that has one.
            </p>
            <ul className="plain stack">
              {pages.map((p) => {
                const owner = pageHeaderSlot(headers, p);
                return (
                  <SlotCard
                    key={p.from}
                    id={`page-${p.to}`}
                    slot={owner ?? tierHeaderSlot(p.to)}
                    title={
                      <h3>
                        {pageLabel(p)} <span className="muted">· {plural(p.count, "star")}</span>
                      </h3>
                    }
                    current={owner ? headers[owner]! : null}
                    note={owner && owner !== tierHeaderSlot(p.to) ? `Set on ${tierLabel(Number(owner.slice(5)))}.` : undefined}
                    fallback="Using the List picture."
                    levels
                  />
                );
              })}
            </ul>
          </>
        )}
      </QueryView>
    </>
  );
}

function SlotCard({
  id,
  slot,
  title,
  current,
  note,
  fallback = "Using the built-in picture.",
  levels = false,
}: {
  id?: string;
  slot: SiteHeaderSlot;
  title: ReactNode;
  current: HeaderImage | null;
  note?: string;
  fallback?: string;
  /** Offer picking a level's existing header picture. */
  levels?: boolean;
}) {
  const [mode, setMode] = useState<"view" | "upload" | "level">("view");
  const save = useEdit((input: HeaderImageInput) => api.mod.setSiteHeader(slot, input), () => setMode("view"));
  return (
    <li className="card stack" id={id}>
      <div className="row spread">
        {title}
        {mode === "view" && (
          <span className="row">
            {levels && (
              <button className="secondary" onClick={() => setMode("level")}>
                Use a level’s picture
              </button>
            )}
            <button className="secondary" onClick={() => setMode("upload")}>
              {current ? "Change" : levels ? "Upload" : "Add image"}
            </button>
          </span>
        )}
      </div>
      {mode === "upload" ? (
        <HeaderImageEditor current={current} pending={save.isPending} error={save.error} onSave={(i) => save.mutate(i)} onCancel={() => setMode("view")} />
      ) : mode === "level" ? (
        <LevelPicturePicker
          pending={save.isPending}
          error={save.error}
          onPick={(h) => save.mutate({ imageId: h.imageId, focusX: h.focusX, focusY: h.focusY })}
          onCancel={() => setMode("view")}
        />
      ) : current ? (
        <>
          <div className="preview wide" style={heroStyle(current)} />
          {note && <p className="muted">{note}</p>}
          {levels && (
            <p>
              <button className="link-button" disabled={save.isPending} onClick={() => save.mutate({ imageId: null })}>
                Remove
              </button>
            </p>
          )}
        </>
      ) : (
        <p className="muted">{fallback}</p>
      )}
    </li>
  );
}

/** Pick one of the levels' header pictures (search by stage, level or hack). */
function LevelPicturePicker({
  onPick,
  onCancel,
  pending,
  error,
}: {
  onPick: (h: HeaderImage) => void;
  onCancel: () => void;
  pending: boolean;
  error: Error | null;
}) {
  const query = useQuery({ queryKey: ["mod-levels"], queryFn: api.mod.levels });
  const [search, setSearch] = useState("");
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const withHeaders = (query.data ?? []).filter((l) => l.header);
  const shown = withHeaders
    .filter((l) => {
      const text = `${l.stage} ${l.level} ${formatHacks(l.hacks)} ${l.hacks.map((h) => h.name).join(" ")}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .slice(0, 24);
  return (
    <div className="stack">
      <div className="row">
        <input autoFocus placeholder="Search stages, levels or hacks…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <p className="error">{error.message}</p>}
      <QueryView query={query}>
        {() =>
          shown.length ? (
            <ul className="plain level-pictures">
              {shown.map((l) => (
                <li key={l.level}>
                  <button className="level-picture" disabled={pending} onClick={() => onPick(l.header!)} title={`Use ${l.stage}’s picture`}>
                    <span className="preview wide" style={heroStyle(l.header)} />
                    <span>
                      {l.stage} <span className="muted">· {formatHacks(l.hacks)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{withHeaders.length ? "No level pictures match." : "No level has a picture yet."}</p>
          )
        }
      </QueryView>
    </div>
  );
}

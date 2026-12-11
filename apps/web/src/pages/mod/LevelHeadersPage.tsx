import type { LevelEntry } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { formatTier } from "../../format";
import { heroStyle } from "../../headers";
import { HeaderImageEditor } from "../../mod/HeaderImageEditor";
import { useEdit } from "../../mod/useEdit";

export function LevelHeadersPage() {
  return (
    <RequireRole role="mod">
      <LevelHeaders />
    </RequireRole>
  );
}

type Show = "missing" | "done" | "all";
const SHOW_LABEL: Record<Show, string> = { missing: "No picture", done: "Has picture", all: "All" };

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Every word of the search must be in the level's stage, hacks or star names. */
function levelMatcher(search: string) {
  const words = fold(search).split(/\s+/).filter(Boolean);
  return (l: LevelEntry) => {
    const text = fold([l.stage, ...l.hacks.flatMap((h) => [h.abbreviation, h.name ?? ""]), ...l.stars.map((s) => s.name)].join(" "));
    return words.every((w) => text.includes(w));
  };
}

function LevelHeaders() {
  const query = useQuery({ queryKey: ["mod-levels"], queryFn: api.mod.levels });
  const [params, setParams] = useSearchParams();
  const show: Show = params.get("show") === "done" || params.get("show") === "all" ? (params.get("show") as Show) : "missing";
  const search = params.get("q") ?? "";
  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const levels = query.data ?? [];
  const matching = useMemo(() => levels.filter(levelMatcher(search)), [levels, search]);
  const counts: Record<Show, number> = {
    missing: matching.filter((l) => !l.header).length,
    done: matching.filter((l) => l.header).length,
    all: matching.length,
  };
  const shown = matching.filter((l) => (show === "all" ? true : show === "done" ? !!l.header : !l.header));

  return (
    <>
      <p className="muted">
        <Link to="/mod">← Mod tools</Link>
      </p>
      <h1>Level headers</h1>
      <p className="muted">
        One picture per level (a stage in its hack), shared by all of that level’s stars: it’s the header on their star pages and the
        picture on their preview cards. Stars without one fall back to their video’s thumbnail on the preview card.
      </p>
      <div className="tabs">
        {(["missing", "done", "all"] as const).map((s) => (
          <button key={s} className={s === show ? "tab active" : "tab"} onClick={() => setParam("show", s === "missing" ? "" : s)}>
            {SHOW_LABEL[s]} <span className="muted">{query.data ? counts[s] : ""}</span>
          </button>
        ))}
      </div>
      <div className="row list-filters">
        <input
          type="search"
          className="star-search"
          placeholder="Search levels, hacks or stars…"
          aria-label="Search levels by stage, hack or star"
          value={search}
          onChange={(e) => setParam("q", e.target.value)}
        />
      </div>
      <QueryView query={query}>
        {() =>
          shown.length === 0 ? (
            <p className="muted">
              {show === "missing" && !search ? "Every level has a picture." : "No levels match."}
            </p>
          ) : (
            <ul className="plain stack">
              {shown.map((l) => (
                <LevelCard key={l.level} level={l} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}

function LevelCard({ level }: { level: LevelEntry }) {
  const [editing, setEditing] = useState(false);
  // A level's picture is saved through any of its stars; the hardest one is as good as any.
  const save = useEdit(api.mod.setStarHeader.bind(null, level.stars[0]!.id), () => setEditing(false));
  const hacks = level.hacks.map((h) => h.abbreviation).join(" / ");
  return (
    <li className="card">
      <div className="level-row">
        {level.header ? (
          <div className="preview wide" style={heroStyle(level.header)} />
        ) : (
          <div className="preview wide level-missing">No picture</div>
        )}
        <div className="stack">
          <div className="row spread">
            <strong>
              {level.stage}
              {hacks && <span className="muted"> · {hacks}</span>}
            </strong>
            {!editing && (
              <button className="secondary" onClick={() => setEditing(true)}>
                {level.header ? "Change" : "Add picture"}
              </button>
            )}
          </div>
          <span className="muted small-inline level-stars">
            {level.stars.length} star{level.stars.length === 1 ? "" : "s"}:{" "}
            {level.stars.map((s, i) => (
              <span key={s.id}>
                {i > 0 && " · "}
                <Link to={`/stars/${s.slug}`}>
                  {formatTier(s.tier)} {s.name}
                </Link>
              </span>
            ))}
          </span>
        </div>
      </div>
      {editing && (
        <div className="level-editor">
          <HeaderImageEditor
            current={level.header}
            pending={save.isPending}
            error={save.error}
            onSave={(input) => save.mutate(input)}
            onCancel={() => setEditing(false)}
          />
        </div>
      )}
    </li>
  );
}

import { formatPoints, LIST_SECTIONS, sectionFor, sectionRange, type HackSummary, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../api";
import { useAuth, useIsMod } from "../auth";
import { QueryView } from "../components";
import { formatHacks, formatTier } from "../format";
import { StarEditForm } from "../mod/StarEditForm";
import { useEdit } from "../mod/useEdit";
import { tierStyle } from "../tiers";
import { heroStyle } from "../headers";
import { InRail, StarPreview } from "../rail";

export function ListPage() {
  const query = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const isMod = useIsMod();
  const [adding, setAdding] = useState(false);
  const [params, setParams] = useSearchParams();
  const section = LIST_SECTIONS.find((s) => s.key === params.get("list")) ?? LIST_SECTIONS[0];
  // Search and hack filter: done here on the list already loaded, so they cost no requests.
  const search = params.get("q") ?? "";
  const hackFilter = params.get("hack") ?? "";
  const filtering = search.trim() !== "" || hackFilter !== "";
  const setFilter = (key: "q" | "hack", value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const clearFilters = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("q");
        next.delete("hack");
        return next;
      },
      { replace: true },
    );
  const headers = useQuery({ queryKey: ["site-headers"], queryFn: api.siteHeaders });
  const header = headers.data?.[`list.${section.key}`];
  // Your own clears, only when you're logged in with a claimed player.
  const { me } = useAuth();
  const mySlug = me?.player?.slug;
  const mine = useQuery({ queryKey: ["player", mySlug], queryFn: () => api.player(mySlug!), enabled: !!mySlug });
  const cleared = mySlug ? new Set(mine.data?.records.map((r) => r.star.id)) : null;
  // The star shown in the preview beside the list: the one last pointed at, else the section's hardest.
  const [previewId, setPreviewId] = useState<number | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setPreviewId(null), [section.key]);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const hackOptions = useMemo(() => allHacks(query.data ?? []), [query.data]);
  // While filtering, matches come from every section; otherwise just the open tab's stars.
  const shown = useMemo(() => {
    const all = query.data ?? [];
    if (filtering) return all.filter(matches(search, hackFilter));
    return all.filter((s) => s.position >= section.from && s.position <= section.to);
  }, [query.data, filtering, search, hackFilter, section]);
  const shownIds = new Set(shown.map((s) => s.id));
  const matchCounts = new Map(LIST_SECTIONS.map((sec) => [sec.key, shown.filter((s) => sectionFor(s.position).key === sec.key).length]));
  const previewed = shown.find((s) => s.id === previewId) ?? shown[0];
  const columns = 5 + (isMod ? 1 : 0) + (cleared ? 1 : 0);
  const point = (id: number, now = false) => {
    clearTimeout(hoverTimer.current);
    // A short wait while hovering, so sweeping the mouse across rows doesn't load every star.
    if (now) setPreviewId(id);
    else hoverTimer.current = setTimeout(() => setPreviewId(id), 120);
  };
  return (
    <>
      <header className={`hero hero-list hero-${section.key}`} style={heroStyle(header)}>
      <div className="row spread page-head">
        <h1>{section.label}</h1>
        {isMod && !adding && (
          <span className="row">
            <Link to="/mod/archived" className="muted">
              Archived stars
            </Link>
            <button onClick={() => setAdding(true)}>+ Add star</button>
          </span>
        )}
      </div>
      <div className="tabs">
        {LIST_SECTIONS.map((s) => (
          <button
            key={s.key}
            className={s.key === section.key && !filtering ? "tab active" : "tab"}
            onClick={() => setParams(s.key === "main" ? {} : { list: s.key })}
          >
            {s.label.replace(" List", "")}{" "}
            <span className="muted">{filtering ? `${matchCounts.get(s.key)} found` : sectionRange(s)}</span>
          </button>
        ))}
      </div>
      </header>
      <div className="row list-filters">
        <input
          type="search"
          className="star-search"
          placeholder="Search stars…"
          aria-label="Search stars by stage or name"
          value={search}
          onChange={(e) => setFilter("q", e.target.value)}
        />
        <select aria-label="Filter by hack" value={hackFilter} onChange={(e) => setFilter("hack", e.target.value)}>
          <option value="">All hacks</option>
          {hackOptions.map((h) => (
            <option key={h.id} value={h.abbreviation}>
              {h.name ? `${h.abbreviation} – ${h.name}` : h.abbreviation}
            </option>
          ))}
        </select>
        {filtering && (
          <button className="secondary" onClick={clearFilters}>
            Clear
          </button>
        )}
      </div>
      {adding && <AddStar onDone={() => setAdding(false)} />}
      {previewed && (
        <InRail>
          <StarPreview star={previewed} />
        </InRail>
      )}
      <QueryView query={query}>
        {(stars) =>
          stars.length === 0 ? (
            <p className="muted">No stars yet.</p>
          ) : filtering && shown.length === 0 ? (
            <p className="muted">No stars match.</p>
          ) : (
            <>
            <table className="list stars">
              <thead>
                <tr>
                  {isMod && <th className="num" title="Reorder stars with the same tier" />}
                  <th className="num">#</th>
                  <th>Star</th>
                  <th className="hide-narrow">Hack</th>
                  <th className="num">Tier</th>
                  <th className="num hide-narrow">Points</th>
                  <th className="num">Clears</th>
                  {cleared && <th className="check" title="Stars you've cleared">You</th>}
                </tr>
              </thead>
              <tbody>
                {stars.map((s, i) => {
                  if (!shownIds.has(s.id)) return null;
                  // While filtering, a heading row starts each section's matches.
                  const sec = sectionFor(s.position);
                  const firstOfSection = filtering && shown.find((x) => sectionFor(x.position).key === sec.key)?.id === s.id;
                  // Neighbours come from the whole list, so ties across a section boundary still reorder.
                  return (
                    <Fragment key={s.id}>
                    {firstOfSection && (
                      <tr className="section-row">
                        <td colSpan={columns}>
                          {sec.label} <span className="muted">{sectionRange(sec)}</span>
                        </td>
                      </tr>
                    )}
                    <tr
                      className={`star-row${s.id === previewed?.id ? " previewed" : ""}`}
                      style={tierStyle(s.tier)}
                      onMouseEnter={() => point(s.id)}
                      onMouseLeave={() => clearTimeout(hoverTimer.current)}
                      onFocus={() => point(s.id, true)}
                    >
                      {isMod && (
                        <td className="num">
                          {!filtering && <TieButtons star={s} prev={stars[i - 1]} next={stars[i + 1]} />}
                        </td>
                      )}
                      <td className="num rank">{s.position}</td>
                      <td>
                        <Link to={`/stars/${s.slug}`}>
                          <span className="stage">{s.stage}</span> – {s.name}
                        </Link>
                      </td>
                      <td className="hack hide-narrow">{formatHacks(s.hacks)}</td>
                      <td className="num tier">{formatTier(s.tier)}</td>
                      <td className="num muted hide-narrow">{s.points === null ? "—" : formatPoints(s.points)}</td>
                      <td className="num">{s.clearCount}</td>
                      {cleared && (
                        <td className="check">
                          {cleared.has(s.id) && (
                            <span className="checkmark" title="You've cleared this star" aria-label="Cleared">
                              ✓
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            </>
          )
        }
      </QueryView>
    </>
  );
}

/** Every hack that has a star on the list, by abbreviation. */
function allHacks(stars: StarSummary[]): HackSummary[] {
  const byId = new Map<number, HackSummary>();
  for (const s of stars) for (const h of s.hacks) byId.set(h.id, h);
  return [...byId.values()].sort((a, b) => a.abbreviation.localeCompare(b.abbreviation));
}

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** A star matches when it has the hack (if one is picked) and every word of the search is in its stage or name. */
function matches(search: string, hack: string) {
  const words = fold(search).split(/\s+/).filter(Boolean);
  return (s: StarSummary) => {
    if (hack && !s.hacks.some((h) => h.abbreviation === hack)) return false;
    const text = fold(`${s.stage} ${s.name}`);
    return words.every((w) => text.includes(w));
  };
}

/** ▲▼ only where a neighbour has exactly the same tier; otherwise the tier decides the order. */
function TieButtons({ star, prev, next }: { star: StarSummary; prev?: StarSummary; next?: StarSummary }) {
  const move = useEdit((direction: "up" | "down") => api.mod.moveStar(star.id, direction));
  const tiedUp = prev !== undefined && prev.tier === star.tier;
  const tiedDown = next !== undefined && next.tier === star.tier;
  if (!tiedUp && !tiedDown) return null;
  return (
    <span className="move-buttons" title={move.error?.message}>
      <button className="secondary tiny" disabled={!tiedUp || move.isPending} onClick={() => move.mutate("up")} aria-label="Move up">
        ▲
      </button>
      <button className="secondary tiny" disabled={!tiedDown || move.isPending} onClick={() => move.mutate("down")} aria-label="Move down">
        ▼
      </button>
    </span>
  );
}

function AddStar({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const create = useEdit(api.mod.createStar, (r) => {
    onDone();
    navigate(`/stars/${r.slug}`);
  });
  return (
    <StarEditForm
      submitLabel="Add star"
      pending={create.isPending}
      error={create.error}
      onSubmit={(input) => create.mutate(input)}
      onCancel={onDone}
    />
  );
}

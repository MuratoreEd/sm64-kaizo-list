import { formatPoints, groupPages, LIST_PAGE, pageHeaderSlot, pageLabel, pageTab, type StarSummary, type TierPage } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../api";
import { useAuth, useIsMod } from "../auth";
import { QueryView } from "../components";
import { formatHacks, plural } from "../format";
import { HackFilter } from "../HackFilter";
import { heroStyle } from "../headers";
import { StarEditForm } from "../mod/StarEditForm";
import { useEdit } from "../mod/useEdit";
import { InRail, StarPreview } from "../rail";
import { allHacks, starMatcher } from "../starFilter";
import { setTopTier, tierStyle } from "../tiers";

/** Stars shown at first while searching; the rest behind a "show all" button. */
const FIRST_RESULTS = 100;

/** Stars per tier, from the loaded list. */
export function tierCounts(stars: StarSummary[]) {
  const counts = new Map<number, number>();
  for (const s of stars) counts.set(s.tier, (counts.get(s.tier) ?? 0) + 1);
  return counts;
}

/**
 * The list, in pages of about 100 stars cut only at tier boundaries (groupPages). Links name a tier
 * (?tier=12), not a page, so they keep working as the grouping shifts: they open whichever page holds
 * that tier and scroll to its header. A tier too big for one page is split into sub-pages (?p=2).
 */
export function ListPage() {
  const query = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const isMod = useIsMod();
  const [adding, setAdding] = useState(false);
  const [params, setParams] = useSearchParams();
  const stars = useMemo(() => query.data ?? [], [query.data]);
  const pages = useMemo(() => groupPages(tierCounts(stars)), [stars]);
  useEffect(() => {
    if (stars.length) setTopTier(stars[0]!.tier);
  }, [stars]);

  const tierParam = Number(params.get("tier")) || null;
  const page: TierPage | undefined =
    (tierParam && (pages.find((p) => tierParam >= p.from && tierParam <= p.to) ?? nearestPage(pages, tierParam))) || pages[0];
  // Only a tier too big for a page by itself is split into sub-pages.
  const subpages = page && page.from === page.to && page.count > LIST_PAGE.oversize ? Math.ceil(page.count / LIST_PAGE.rowsPerSubpage) : 1;
  const subpage = Math.min(subpages, Math.max(1, Number(params.get("p")) || 1));

  // Search and hack filter: done here on the list already loaded, so they cost no requests.
  const search = params.get("q") ?? "";
  const hackFilter = params.get("hack") ?? "";
  const filtering = search.trim() !== "" || hackFilter !== "";
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [search, hackFilter]);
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
  const goTo = (tier: number, p?: number) => setParams(p && p > 1 ? { tier: String(tier), p: String(p) } : { tier: String(tier) });

  // The open page's own picture (set on one of its tiers), else the list's.
  const headers = useQuery({ queryKey: ["site-headers"], queryFn: api.siteHeaders }).data;
  const pageSlot = headers && page && !filtering ? pageHeaderSlot(headers, page) : null;
  const header = (pageSlot && headers?.[pageSlot]) || headers?.list;
  // Your own clears, only when you're logged in with a claimed player.
  const { me } = useAuth();
  const mySlug = me?.player?.slug;
  const mine = useQuery({ queryKey: ["player", mySlug], queryFn: () => api.player(mySlug!), enabled: !!mySlug });
  const cleared = mySlug ? new Set(mine.data?.records.map((r) => r.star.id)) : null;

  const hackOptions = useMemo(() => allHacks(stars), [stars]);
  // While filtering, matches come from every page; otherwise the open page (or sub-page).
  const matches = useMemo(() => (filtering ? stars.filter(starMatcher(search, hackFilter)) : []), [stars, filtering, search, hackFilter]);
  const shown = useMemo(() => {
    if (filtering) return showAll ? matches : matches.slice(0, FIRST_RESULTS);
    if (!page) return [];
    const inPage = stars.filter((s) => s.tier >= page.from && s.tier <= page.to);
    return subpages > 1 ? inPage.slice((subpage - 1) * LIST_PAGE.rowsPerSubpage, subpage * LIST_PAGE.rowsPerSubpage) : inPage;
  }, [stars, filtering, matches, showAll, page, subpage, subpages]);
  const counts = useMemo(() => tierCounts(filtering ? matches : stars), [filtering, matches, stars]);
  const pageTiers = page ? [...tierCounts(stars).keys()].filter((t) => t >= page.from && t <= page.to) : [];

  // A link to a tier scrolls to its header once the page is showing (the page's own top tier is
  // already at the top, so tabs don't scroll).
  useEffect(() => {
    if (!tierParam || filtering || !shown.length || tierParam === page?.to) return;
    document.getElementById(`tier-${tierParam}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [tierParam, filtering, shown.length, page?.to]);

  // The star shown in the preview beside the list: the one last pointed at, else the first shown.
  const [previewId, setPreviewId] = useState<number | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setPreviewId(null), [page?.from, subpage]);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const previewed = shown.find((s) => s.id === previewId) ?? shown[0];
  const columns = 5 + (cleared ? 1 : 0);
  const point = (id: number, now = false) => {
    clearTimeout(hoverTimer.current);
    // A short wait while hovering, so sweeping the mouse across rows doesn't load every star.
    if (now) setPreviewId(id);
    else hoverTimer.current = setTimeout(() => setPreviewId(id), 120);
  };

  return (
    <>
      <header className="hero hero-list" style={heroStyle(header)}>
        <div className="row spread page-head">
          <h1>{filtering ? "Search" : page ? pageLabel(page) : "The list"}</h1>
          {isMod && !adding && (
            <span className="row">
              {page && !filtering && (
                <Link to={`/mod/headers#page-${page.to}`} className="muted">
                  Page header
                </Link>
              )}
              <Link to="/mod/votes" className="muted">
                Tier votes
              </Link>
              <Link to="/mod/archived" className="muted">
                Archived stars
              </Link>
              <button onClick={() => setAdding(true)}>+ Add star</button>
            </span>
          )}
        </div>
        <div className="tabs" role="tablist" aria-label="List pages">
          {pages.map((p) => (
            <button
              key={p.from}
              role="tab"
              aria-selected={p === page && !filtering}
              className={p === page && !filtering ? "tab active" : "tab"}
              onClick={() => (filtering ? setParams({ tier: String(p.to) }) : goTo(p.to))}
            >
              {pageTab(p)} <span className="tab-count">({filtering ? `${countIn(counts, p)} found` : p.count})</span>
            </button>
          ))}
        </div>
      </header>
      <div className="row list-filters">
        <input
          type="search"
          className="star-search"
          placeholder="Search stars or hacks…"
          aria-label="Search stars by stage, name or hack"
          value={search}
          onChange={(e) => setFilter("q", e.target.value)}
        />
        <HackFilter hacks={hackOptions} value={hackFilter} onChange={(v) => setFilter("hack", v)} />
        {filtering && (
          <button className="secondary" onClick={clearFilters}>
            Clear
          </button>
        )}
      </div>
      {!filtering && pageTiers.length > 1 && (
        <div role="navigation" className="tier-jump row" aria-label="Jump to a tier">
          {pageTiers.map((t) => (
            <button key={t} className="tier-num tier-jump-chip" style={tierStyle(t)} onClick={() => goTo(t)} title={`Tier ${t} · ${plural(counts.get(t) ?? 0, "star")}`}>
              {t}
            </button>
          ))}
        </div>
      )}
      {adding && <AddStar onDone={() => setAdding(false)} />}
      {previewed && (
        <InRail>
          <StarPreview star={previewed} />
        </InRail>
      )}
      <QueryView query={query}>
        {(all) =>
          all.length === 0 ? (
            <p className="muted">No stars yet.</p>
          ) : filtering && matches.length === 0 ? (
            <p className="muted">No stars match.</p>
          ) : (
            <>
              {filtering && (
                <p className="muted">
                  {matches.length} star{matches.length === 1 ? "" : "s"} found{matches.length > shown.length ? `, showing the hardest ${shown.length}` : ""}.
                </p>
              )}
              {!filtering && subpages > 1 && <SubpageNav page={page!} subpage={subpage} subpages={subpages} goTo={goTo} />}
              <table className="list stars">
                <thead>
                  <tr>
                    <th>Star</th>
                    <th className="hide-narrow">Hack</th>
                    <th className="num">Tier</th>
                    <th className="num hide-narrow">Points</th>
                    <th className="num">Clears</th>
                    {cleared && (
                      <th className="check" title="Stars you've cleared">
                        You
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s, i) => (
                    <Fragment key={s.id}>
                      {/* Each tier starts with its header: the stars in it are ties, shown most-cleared first. */}
                      {(i === 0 || shown[i - 1]!.tier !== s.tier) && (
                        <tr className="tier-row" id={`tier-${s.tier}`} style={tierStyle(s.tier)}>
                          <td colSpan={columns}>
                            <span className="tier-numeral">{s.tier}</span>
                            <span>
                              Tier {s.tier} <span className="muted">· {plural(counts.get(s.tier) ?? 0, "star")}</span>
                              {!filtering && subpages > 1 && (
                                <span className="muted">
                                  {" "}
                                  · showing {(subpage - 1) * LIST_PAGE.rowsPerSubpage + 1}–{Math.min(page!.count, subpage * LIST_PAGE.rowsPerSubpage)}
                                </span>
                              )}
                            </span>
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
                        <td>
                          <Link to={`/stars/${s.slug}`}>
                            <span className="stage">{s.stage}</span> – {s.name}
                          </Link>
                          {s.anchor && (
                            <span className="anchor-badge" title="Anchor: a well-known star that shows what this tier feels like">
                              anchor
                            </span>
                          )}
                          {isMod && s.tierLocked && !s.anchor && (
                            <span className="muted small-inline" title="Tier locked: votes don't move it">
                              {" "}
                              🔒
                            </span>
                          )}
                          <span className="hack-inline show-narrow">{formatHacks(s.hacks)}</span>
                        </td>
                        <td className="hack hide-narrow">{formatHacks(s.hacks)}</td>
                        <td className="num tier" title={`Tier ${s.tier}`}>
                          <span className="tier-cell">
                            <span className="tier-meter hide-narrow" aria-hidden />
                            <span className="tier-num">{s.tier}</span>
                          </span>
                        </td>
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
                  ))}
                </tbody>
              </table>
              {filtering && matches.length > shown.length && (
                <p>
                  <button className="secondary" onClick={() => setShowAll(true)}>
                    Show all {matches.length}
                  </button>
                </p>
              )}
              {!filtering && subpages > 1 && <SubpageNav page={page!} subpage={subpage} subpages={subpages} goTo={goTo} />}
            </>
          )
        }
      </QueryView>
    </>
  );
}

/** The page holding the tier nearest to `tier`, for a link to an empty tier. */
function nearestPage(pages: TierPage[], tier: number) {
  let best: TierPage | undefined;
  let dist = Infinity;
  for (const p of pages) {
    const d = tier > p.to ? tier - p.to : tier < p.from ? p.from - tier : 0;
    if (d < dist) [best, dist] = [p, d];
  }
  return best;
}


const countIn = (counts: Map<number, number>, p: TierPage) => {
  let n = 0;
  for (const [t, c] of counts) if (t >= p.from && t <= p.to) n += c;
  return n;
};

function SubpageNav({ page, subpage, subpages, goTo }: { page: TierPage; subpage: number; subpages: number; goTo: (tier: number, p?: number) => void }) {
  return (
    <div role="navigation" className="row subpages" aria-label={`Pages of tier ${page.from}`}>
      <button className="secondary tiny" disabled={subpage === 1} onClick={() => goTo(page.from, subpage - 1)}>
        ‹ Prev
      </button>
      {Array.from({ length: subpages }, (_, i) => i + 1).map((n) => (
        <button key={n} className={n === subpage ? "tiny" : "secondary tiny"} aria-current={n === subpage ? "page" : undefined} onClick={() => goTo(page.from, n)}>
          {n}
        </button>
      ))}
      <button className="secondary tiny" disabled={subpage === subpages} onClick={() => goTo(page.from, subpage + 1)}>
        Next ›
      </button>
    </div>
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

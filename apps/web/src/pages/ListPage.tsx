import { formatPoints, groupPages, LIST_PAGE, pageHeaderSlot, pageLabel, type HackSummary, type StarSummary, type TierPage } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../api";
import { useAuth, useIsMod } from "../auth";
import { QueryView } from "../components";
import { formatHacks, formatRating, formatTier, plural, tierName } from "../format";
import { HackFilter } from "../HackFilter";
import { heroStyle, useLoadedHeader } from "../headers";
import { StarEditForm } from "../mod/StarEditForm";
import { useEdit } from "../mod/useEdit";
import { InRail, StarPreview } from "../rail";
import { useSettings } from "../settings";
import { allHacks, starMatcher } from "../starFilter";
import { setTopTier, tierStyle } from "../tiers";

/** The search page's heading says what is being searched for: the hack, the words, or both. */
const searchTitle = (search: string, hack: string) => [hack, search.trim() && `“${search.trim()}”`].filter(Boolean).join(" · ") || "Search";

/** A star's hacks, each a link to the list filtered to that hack, with the full name on hover. */
function HackLinks({ hacks }: { hacks: HackSummary[] }) {
  if (!hacks.length) return <>—</>;
  return (
    <>
      {hacks.map((h, i) => (
        <Fragment key={h.id}>
          {i > 0 && " / "}
          <Link to={`/?hack=${encodeURIComponent(h.abbreviation)}`} className="hack-link" title={h.name ?? undefined}>
            {h.abbreviation}
          </Link>
        </Fragment>
      ))}
    </>
  );
}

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
  // A page too big to show at once is split into sub-pages.
  const subpages = page && page.count > LIST_PAGE.oversize ? Math.ceil(page.count / LIST_PAGE.rowsPerSubpage) : 1;
  const subpage = Math.min(subpages, Math.max(1, Number(params.get("p")) || 1));

  // Search and hack filter: done here on the list already loaded, so they cost no requests.
  const search = params.get("q") ?? "";
  const hackFilter = params.get("hack") ?? "";
  const filtering = search.trim() !== "" || hackFilter !== "";
  // While searching, a tab narrows the results to its page (?in=<tier>), leaving ?tier alone so that
  // clearing the search goes back to the page you were on.
  const scopeParam = filtering ? Number(params.get("in")) || null : null;
  const scope = scopeParam ? pages.find((p) => scopeParam >= p.from && scopeParam <= p.to) : undefined;
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [search, hackFilter, scope?.from]);
  const setFilter = (key: "q" | "hack", value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("in");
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
        next.delete("in");
        return next;
      },
      { replace: true },
    );
  /** The link for a tab: the page itself, or while searching, the search narrowed to (or widened from) it. */
  const tabSearch = (p: TierPage) => {
    if (!filtering) return `?tier=${p.to}`;
    const next = new URLSearchParams(params);
    if (p === scope) next.delete("in");
    else next.set("in", String(p.to));
    return `?${next}`;
  };
  const goTo = (tier: number, p?: number) => setParams(p && p > 1 ? { tier: String(tier), p: String(p) } : { tier: String(tier) });

  // The open page's own picture (set on one of its tiers), else the list's.
  const headers = useQuery({ queryKey: ["site-headers"], queryFn: api.siteHeaders }).data;
  const pageSlot = headers && page && !filtering ? pageHeaderSlot(headers, page) : null;
  // A picture that fails to load falls back to the list's, then to the built-in one in theme.css.
  const listHeader = useLoadedHeader(headers?.list);
  const slotHeader = useLoadedHeader(pageSlot ? headers?.[pageSlot] : null);
  const header = slotHeader || listHeader;
  // Your own clears, only when you're logged in with a claimed player.
  const { me } = useAuth();
  const mySlug = me?.player?.slug;
  const mine = useQuery({ queryKey: ["player", mySlug], queryFn: () => api.player(mySlug!), enabled: !!mySlug });
  const cleared = mySlug ? new Set(mine.data?.records.map((r) => r.star.id)) : null;

  // While words are typed, each hack's count is how many of its stars match them, so picking a hack
  // never leads to an empty list unexpectedly; hacks with none sink to the end of the list.
  const hackOptions = useMemo(() => {
    const base = allHacks(stars);
    if (!search.trim()) return base;
    const inSearch = new Map(allHacks(stars.filter(starMatcher(search, ""))).map((h) => [h.id, h.count]));
    return base.map((h) => ({ ...h, count: inSearch.get(h.id) ?? 0 }));
  }, [stars, search]);
  // While filtering, matches come from every page (or the one the search is narrowed to); otherwise
  // the open page (or sub-page).
  const allMatches = useMemo(() => (filtering ? stars.filter(starMatcher(search, hackFilter)) : []), [stars, filtering, search, hackFilter]);
  const matches = useMemo(
    () => (scope ? allMatches.filter((s) => s.tier >= scope.from && s.tier <= scope.to) : allMatches),
    [allMatches, scope],
  );
  const shown = useMemo(() => {
    if (filtering) return showAll ? matches : matches.slice(0, FIRST_RESULTS);
    if (!page) return [];
    const inPage = stars.filter((s) => s.tier >= page.from && s.tier <= page.to);
    return subpages > 1 ? inPage.slice((subpage - 1) * LIST_PAGE.rowsPerSubpage, subpage * LIST_PAGE.rowsPerSubpage) : inPage;
  }, [stars, filtering, matches, showAll, page, subpage, subpages]);
  const counts = useMemo(() => tierCounts(filtering ? allMatches : stars), [filtering, allMatches, stars]);
  const pageTiers = page ? [...tierCounts(stars).keys()].filter((t) => t >= page.from && t <= page.to) : [];

  // A link to a tier scrolls to its header once the page is showing (the page's own top tier is
  // already at the top, so tabs don't scroll).
  useEffect(() => {
    if (!tierParam || filtering || !shown.length || tierParam === page?.to) return;
    scrollToTier(tierParam);
  }, [tierParam, filtering, shown.length, page?.to]);

  // Opening another page or sub-page (a tab, Prev/Next) starts you at the top of its table, if you'd
  // scrolled past it; otherwise "Next" at the bottom would leave you at the bottom of the next page.
  const tableRef = useRef<HTMLTableElement>(null);
  const pageKey = filtering ? `search:${scope?.from ?? ""}` : `${page?.from}:${subpage}`;
  const lastPageKey = useRef(pageKey);
  useEffect(() => {
    if (lastPageKey.current === pageKey) return;
    lastPageKey.current = pageKey;
    if (!filtering && tierParam && tierParam !== page?.to) return; // scrolled to that tier instead
    const table = tableRef.current;
    if (table && table.getBoundingClientRect().top < 0) table.scrollIntoView({ block: "start", behavior: scrollBehavior() });
  }, [pageKey, filtering, tierParam, page?.to]);

  // "/" (or Ctrl/Cmd+K) jumps to the search box from anywhere on the page.
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      const slash = e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey;
      const k = e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey;
      if (!slash && !k) return;
      e.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The tab title names what's open, so tabs, history and screen readers can tell pages apart.
  useEffect(() => {
    const what = filtering
      ? `Search${search.trim() ? `: ${search.trim()}` : ""}${hackFilter ? ` in ${hackFilter}` : ""}`
      : page
        ? pageLabel(page)
        : "The list";
    document.title = `${what} · Kaizo64`;
  }, [filtering, search, hackFilter, page]);
  useEffect(() => () => void (document.title = "Kaizo64"), []);

  // On phones the tabs are one scrolling row: keep the open page's tab in view.
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabsRef.current;
    const active = row?.querySelector<HTMLElement>(".tab.active");
    if (!row || !active || row.scrollWidth <= row.clientWidth) return;
    const offset = active.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
    row.scrollLeft = offset - (row.clientWidth - active.offsetWidth) / 2;
  }, [page?.from, scope?.from, filtering, pages.length]);

  // The star shown in the preview beside the list: the one last pointed at, else the first shown.
  const [previewId, setPreviewId] = useState<number | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setPreviewId(null), [page?.from, subpage]);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const previewed = shown.find((s) => s.id === previewId) ?? shown[0];
  // Rows are always grouped under tier headers, which carry the tier and points, so rows don't repeat
  // them. Filtered to one hack, the Hack column would repeat the filter on every row, so it goes too.
  const showHack = !hackFilter;
  // The last column is an empty filler that takes the spare width on wide screens, so the numbers sit
  // beside the star names instead of a long way off at the far edge.
  const { legacyColumn } = useSettings();
  const columns = 3 + (showHack ? 1 : 0) + (cleared ? 1 : 0) + (legacyColumn ? 1 : 0);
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
          <h1>{filtering ? searchTitle(search, hackFilter) : page ? pageLabel(page) : "The list"}</h1>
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
        {/* role rather than <nav>: the sidebar's nav styles apply to every nav element */}
        <div role="navigation" className="tabs" aria-label={filtering ? "Narrow the search to a page" : "List pages"} ref={tabsRef}>
          {filtering && (
            <span className="tabs-label" aria-hidden="true">
              {scope ? "Narrowed to:" : "Narrow to:"}
            </span>
          )}
          {pages.map((p) => {
            const active = filtering ? p === scope : p === page;
            const found = filtering ? countIn(counts, p) : p.count;
            const label = (
              <>
                {pageLabel(p)} <span className="tab-count">· {found}</span>
              </>
            );
            // Nothing found on a page: nothing to narrow to.
            return filtering && found === 0 ? (
              <span key={p.from} className="tab empty" aria-disabled="true">
                {label}
              </span>
            ) : (
              <Link
                key={p.from}
                to={{ search: tabSearch(p) }}
                replace={filtering}
                className={active ? "tab active" : "tab"}
                aria-current={active ? "page" : undefined}
                title={filtering ? (active ? "Search every page again" : `Only show matches in ${pageLabel(p)}`) : undefined}
              >
                {label}
              </Link>
            );
          })}
        </div>
      </header>
      <div className="row list-filters">
        <input
          ref={searchRef}
          type="search"
          className="star-search"
          placeholder="Search stars or hacks…  ( / )"
          aria-keyshortcuts="/ Control+K Meta+K"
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
        <div role="navigation" className="tier-jump row" aria-labelledby="tier-jump-label">
          <span className="tier-jump-label" id="tier-jump-label">
            Jump to tier
          </span>
          {pageTiers.map((t) => (
            <button
              key={t}
              className="tier-num tier-jump-chip"
              style={tierStyle(t)}
              onClick={() => {
                goTo(t);
                scrollToTier(t); // also when it's already the tier in the link, after scrolling away
              }}
              title={`${tierName(t)} · ${plural(counts.get(t) ?? 0, "star")}`}
              aria-label={`${tierName(t)}, ${plural(counts.get(t) ?? 0, "star")}`}
            >
              {formatTier(t)}
            </button>
          ))}
          <Link to="/resources#how-tiers-work" className="tier-help">
            How tiers work
          </Link>
        </div>
      )}
      {adding && <AddStar onDone={() => setAdding(false)} />}
      {previewed && (
        <InRail>
          <StarPreview star={previewed} />
        </InRail>
      )}
      {/* always in the page, so screen readers announce each new count as the search changes */}
      <p className="visually-hidden" role="status">
        {filtering && query.data ? (matches.length ? `${plural(matches.length, "star")} found` : "No stars match") : ""}
      </p>
      <QueryView query={query}>
        {(all) =>
          all.length === 0 ? (
            <p className="muted">No stars yet.</p>
          ) : filtering && matches.length === 0 ? (
            <div className="empty-search">
              <p>
                No stars match{search.trim() && <> “{search.trim()}”</>}
                {hackFilter && <> in {hackFilter}</>}
                {scope && <> on {pageLabel(scope)}</>}.
              </p>
              <div className="row">
                {scope && (
                  <Link className="button secondary" replace to={{ search: tabSearch(scope) }}>
                    Search every page
                  </Link>
                )}
                {search.trim() && hackFilter && (
                  <button className="secondary" onClick={() => setFilter("hack", "")}>
                    Search all hacks
                  </button>
                )}
                <button className="secondary" onClick={clearFilters}>
                  Clear search
                </button>
              </div>
            </div>
          ) : (
            <>
              {filtering && (
                <p className="muted">
                  {matches.length} star{matches.length === 1 ? "" : "s"} found{matches.length > shown.length ? `, showing the hardest ${shown.length}` : ""}.
                </p>
              )}
              {!filtering && subpages > 1 && <SubpageNav page={page!} subpage={subpage} subpages={subpages} goTo={goTo} />}
              <table className="list stars" ref={tableRef}>
                <thead>
                  <tr>
                    <th>Star</th>
                    {showHack && <th className="hide-narrow">Hack</th>}
                    {legacyColumn && (
                      <th className="num legacy" title="The star's rating in the Google Sheet, before tiers were split into thirds">
                        Legacy
                      </th>
                    )}
                    <th className="num">Clears</th>
                    {cleared && (
                      <th className="check" title="Stars you've cleared">
                        You
                      </th>
                    )}
                    <th className="fill" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s, i) => (
                    <Fragment key={s.id}>
                      {/* Each tier starts with its header: the stars in it are ties, shown most-cleared first. */}
                      {(i === 0 || shown[i - 1]!.tier !== s.tier) && (
                        <tr className={(counts.get(s.tier) ?? 0) <= 2 ? "tier-row sparse" : "tier-row"} id={`tier-${s.tier}`} style={tierStyle(s.tier)}>
                          <td colSpan={columns}>
                            <span className="tier-numeral">{formatTier(s.tier)}</span>
                            <span>
                              {tierName(s.tier)} <span className="muted">· {plural(counts.get(s.tier) ?? 0, "star")}</span>
                              {s.points !== null && <span className="muted tier-points"> · {formatPoints(s.points)} points each</span>}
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
                            <Link
                              to="/resources#anchors"
                              className="anchor-badge"
                              title="Anchor: a well-known star whose tier is agreed, showing what this tier feels like"
                            >
                              anchor
                            </Link>
                          )}
                          {isMod && s.tierLocked && !s.anchor && (
                            <span className="muted small-inline" title="Tier locked: votes don't move it">
                              {" "}
                              🔒
                            </span>
                          )}
                          {showHack && <span className="hack-inline show-narrow">{formatHacks(s.hacks)}</span>}
                        </td>
                        {showHack && (
                          <td className="hack hide-narrow">
                            <HackLinks hacks={s.hacks} />
                          </td>
                        )}
                        {legacyColumn && <td className="num legacy">{formatRating(s.legacyTier)}</td>}
                        <td className="num clears">{s.clearCount}</td>
                        {cleared && (
                          <td className="check">
                            {cleared.has(s.id) && (
                              <span className="checkmark" title="You've cleared this star">
                                <span aria-hidden>✓</span>
                                <span className="visually-hidden">Cleared</span>
                              </span>
                            )}
                          </td>
                        )}
                        <td className="fill" aria-hidden="true" />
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

/** Smooth scrolling, unless the visitor asked for reduced motion. */
const scrollBehavior = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

const scrollToTier = (tier: number) => document.getElementById(`tier-${tier}`)?.scrollIntoView({ block: "start", behavior: scrollBehavior() });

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
    <div role="navigation" className="row subpages" aria-label={`Pages of ${pageLabel(page)}`}>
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

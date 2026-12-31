import { hasRole, type BackgroundSlide } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { rememberReturnPath, useAuth } from "./auth";
import { Avatar } from "./components";
import { Backdrop } from "./Backdrop";
import { ClaimPrompt } from "./ClaimPrompt";
import { useFeature } from "./features";
import { useDuelTurns } from "./games/duels";
import { RAIL_QUERY, RailSlot, RecentActivity, useMediaQuery } from "./rail";
import { useCallback, useEffect, useState } from "react";

export function Layout() {
  const { me, loading } = useAuth();
  const location = useLocation();
  const isMod = hasRole(me?.role, "mod");
  const games = useFeature("games");
  // Mods see how many submissions are waiting, so the queue doesn't get forgotten.
  const waiting = useQuery({
    queryKey: ["submissions", "count"],
    queryFn: api.pendingSubmissionCount,
    enabled: isMod,
    refetchInterval: 5 * 60_000,
  });
  const turns = useDuelTurns();
  const wide = useMediaQuery(RAIL_QUERY);
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);
  const [backdrop, setBackdrop] = useState<BackgroundSlide | null>(null);
  const onShow = useCallback((slide: BackgroundSlide | null) => setBackdrop(slide), []);
  // "Peeking" hides the page and unblurs the background, to look at the picture itself.
  const [peek, setPeek] = useState(false);
  const peeking = peek && !!backdrop;
  useEffect(() => {
    if (!peeking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPeek(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [peeking]);
  return (
    <div className={`shell${wide ? " has-rail" : ""}${backdrop ? " has-backdrop" : ""}${peeking ? " peeking" : ""}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Backdrop onShow={onShow} />
      <header className="topbar">
        <NavLink to="/" className="brand">
          Kaizo64
        </NavLink>
        <nav>
          <NavLink to="/" end>
            List
          </NavLink>
          <NavLink to="/leaderboards">Leaderboards</NavLink>
          {games && (
            <NavLink to="/games">
              Games
              {turns > 0 && (
                <span className="count" title={`${turns} ${turns === 1 ? "duel is" : "duels are"} waiting for you`}>
                  {turns}
                  <span className="visually-hidden"> {turns === 1 ? "duel is" : "duels are"} waiting for you</span>
                </span>
              )}
            </NavLink>
          )}
          <NavLink to="/resources">Resources</NavLink>
          {me && <NavLink to="/submit">Submit</NavLink>}
          {isMod && (
            <NavLink to="/mod">
              Mod{!!waiting.data?.count && <span className="count">{waiting.data.count}</span>}
            </NavLink>
          )}
          {loading ? null : me ? (
            <NavLink to="/account" className="account-link">
              <Avatar url={me.avatarUrl} name={me.displayName} size={22} />
              {me.displayName}
            </NavLink>
          ) : (
            <Link to="/login" onClick={() => location.pathname !== "/login" && rememberReturnPath(location.pathname)}>
              Log in
            </Link>
          )}
        </nav>
        {backdrop && (
          <div className="backdrop-info">
            <BackdropCaption slide={backdrop} />
            <button className="peek-button" onClick={() => setPeek(true)} aria-label="Hide the page to see the background" title="Hide the page to see the background">
              <EyeIcon />
            </button>
          </div>
        )}
      </header>
      {peeking && (
        <div className="peek-bar">
          <BackdropCaption slide={backdrop} onFollow={() => setPeek(false)} />
          <button className="peek-button" onClick={() => setPeek(false)} autoFocus aria-label="Show the page again" title="Show the page again (Esc)">
            <EyeIcon closed />
          </button>
        </div>
      )}
      <RailSlot.Provider value={wide ? railSlot : null}>
        <main id="main" tabIndex={-1}>
          <ClaimPrompt />
          <Outlet />
        </main>
      </RailSlot.Provider>
      {wide && (
        <aside className="rail" aria-label="Star preview and recent activity">
          <div ref={setRailSlot} />
          <RecentActivity />
        </aside>
      )}
    </div>
  );
}

/** "Background: <level>", linking to the level's hardest star. */
function BackdropCaption({ slide, onFollow }: { slide: BackgroundSlide; onFollow?: () => void }) {
  const hacks = slide.hacks.join(", ");
  return (
    <p className="backdrop-caption" title={hacks ? `${slide.caption} (${hacks})` : slide.caption}>
      <Link to={`/stars/${slide.starSlug}`} onClick={onFollow}>
        {slide.caption}
      </Link>
    </p>
  );
}

function EyeIcon({ closed = false }: { closed?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {closed && <path d="M4 4l16 16" />}
    </svg>
  );
}

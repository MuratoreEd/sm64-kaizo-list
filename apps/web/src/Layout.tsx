import { hasRole, type BackgroundSlide } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { rememberReturnPath, useAuth } from "./auth";
import { Avatar } from "./components";
import { Backdrop } from "./Backdrop";
import { ClaimPrompt } from "./ClaimPrompt";
import { RAIL_QUERY, RailSlot, RecentActivity, useMediaQuery } from "./rail";
import { useCallback, useState } from "react";

export function Layout() {
  const { me, loading } = useAuth();
  const location = useLocation();
  const isMod = hasRole(me?.role, "mod");
  // Mods see how many submissions are waiting, so the queue doesn't get forgotten.
  const waiting = useQuery({
    queryKey: ["submissions", "count"],
    queryFn: api.pendingSubmissionCount,
    enabled: isMod,
    refetchInterval: 5 * 60_000,
  });
  const wide = useMediaQuery(RAIL_QUERY);
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);
  const [backdrop, setBackdrop] = useState<BackgroundSlide | null>(null);
  const onShow = useCallback((slide: BackgroundSlide | null) => setBackdrop(slide), []);
  return (
    <div className={`shell${wide ? " has-rail" : ""}${backdrop ? " has-backdrop" : ""}`}>
      <Backdrop onShow={onShow} />
      <header className="topbar">
        <NavLink to="/" className="brand">
          SM64 Kaizo List
        </NavLink>
        <nav>
          <NavLink to="/" end>
            List
          </NavLink>
          <NavLink to="/leaderboards">Leaderboards</NavLink>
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
        {backdrop?.caption && (
          <p className="backdrop-caption" title="The picture in the background">
            {backdrop.caption}
          </p>
        )}
      </header>
      <RailSlot.Provider value={wide ? railSlot : null}>
        <main>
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

import { hasRole } from "@kaizo/shared";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { rememberReturnPath, useAuth } from "./auth";
import { Avatar } from "./components";

export function Layout() {
  const { me, loading } = useAuth();
  const location = useLocation();
  return (
    <div className="shell">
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
          {hasRole(me?.role, "mod") && <NavLink to="/mod">Mod</NavLink>}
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
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

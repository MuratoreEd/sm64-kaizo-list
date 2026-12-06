import { NavLink, Outlet } from "react-router";

export function Layout() {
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
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole, useAuth } from "../../auth";
import { hasRole } from "@kaizo/shared";

export function ModHomePage() {
  return (
    <RequireRole role="mod">
      <ModHome />
    </RequireRole>
  );
}

function ModHome() {
  const pending = useQuery({ queryKey: ["claims", "pending"], queryFn: () => api.claims("pending") });
  const submissions = useQuery({ queryKey: ["submissions", "count"], queryFn: api.pendingSubmissionCount });
  const isAdmin = hasRole(useAuth().me?.role, "admin");
  return (
    <>
      <h1>Mod tools</h1>
      <ul className="plain stack">
        <li className="card">
          <Link to="/mod/submissions">Submissions</Link>
          {!!submissions.data?.count && <span className="badge">{submissions.data.count} pending</span>}
          <p className="muted">Clears and new stars people submitted. Watch the video, then approve or reject.</p>
        </li>
        <li className="card">
          <Link to="/mod/votes">Tier votes</Link>
          <p className="muted">Every star with votes, weighed against today’s tiers. Flagged stars (strong votes that disagree) come first; lock or anchor them from the star page.</p>
        </li>
        <li className="card">
          <Link to="/mod/games">Games</Link>
          <p className="muted">The coming daily and weekly stars and Guess the Tier clips, which you can swap, and reported star packs.</p>
        </li>
        <li className="card">
          <Link to="/mod/claims">Player claims</Link>
          {pending.data && pending.data.length > 0 && <span className="badge">{pending.data.length} pending</span>}
          <p className="muted">People asking to be linked to a player on the list.</p>
        </li>
        <li className="card">
          <Link to="/mod/users">Accounts</Link>
          <p className="muted">Everyone who has logged in: link them to players, give or take coins, and (admins) set roles.</p>
        </li>
        <li className="card">
          <Link to="/mod/history">History</Link>
          <p className="muted">Every change made on the site, with Revert buttons.</p>
        </li>
        <li className="card">
          <Link to="/mod/hacks">Hacks</Link>
          <p className="muted">Remove or merge hacks, and edit their names, creators and download links.</p>
        </li>
        <li className="card">
          <Link to="/mod/levels">Level headers</Link>
          <p className="muted">One picture per level, shared by its stars’ pages, preview cards and the background slideshow. Lists the levels still missing one.</p>
        </li>
        <li className="card">
          <Link to="/mod/headers">Header images</Link>
          <p className="muted">Pictures behind the list and leaderboard titles.</p>
        </li>
        <li className="card">
          <Link to="/mod/archived">Archived stars</Link>
          <p className="muted">Stars removed from the list, which can be restored.</p>
        </li>
        <li className="card">
          <Link to="/mod/banned">Banned players</Link>
          <p className="muted">Players whose clears are hidden and who can’t submit. Ban or unban from a player’s page.</p>
        </li>
        {isAdmin && (
          <li className="card">
            <Link to="/admin/usage">Service usage</Link>
            <span className="badge">admin</span>
            <p className="muted">How close the database, API and image storage are to their free-tier limits.</p>
          </li>
        )}
      </ul>
      <p className="muted">
        Stars, clears and players are edited right on their own pages: when you’re logged in as a mod you’ll see edit buttons there.
      </p>
    </>
  );
}

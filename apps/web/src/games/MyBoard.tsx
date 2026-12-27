import type { StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { rememberReturnPath, useAuth } from "../auth";
import { QueryView } from "../components";
import { useMyPlayer } from "../useMyClears";

/** Loads the list and your clears of it (none when you're logged out or not on the list yet), then shows `children`. */
export function MyBoard({ children }: { children: (list: StarSummary[], clears: StarSummary[]) => ReactNode }) {
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const { me, loading } = useAuth();
  const player = useMyPlayer();
  return (
    <QueryView query={stars}>
      {(list) => {
        if (loading || (me?.player && player.isPending)) return <p className="muted">Loading…</p>;
        const mine = new Set(player.data?.records.map((r) => r.star.id));
        return children(
          list,
          list.filter((s) => mine.has(s.id)),
        );
      }}
    </QueryView>
  );
}

/** For visitors who are logged out: why the board is empty. */
export function LoginHint({ path }: { path: string }) {
  const { me } = useAuth();
  if (me) return null;
  return (
    <p>
      <Link to="/login" onClick={() => rememberReturnPath(path)}>
        Log in
      </Link>{" "}
      to see your own clears here.
    </p>
  );
}

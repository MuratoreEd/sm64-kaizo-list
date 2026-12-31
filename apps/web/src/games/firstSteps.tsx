import { FIRST_STEPS, firstStepsDone, GAMES, type PlayerDetail } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { useFeature } from "../features";
import { starTitle } from "../format";

const KEY = "kaizo64.first-steps";

/** The steps ticked by hand, which only this browser knows. */
function savedTicks(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

/** The starter stars. Fails quietly while the API is older than the site, during a deploy. */
export function useStarters() {
  const enabled = useFeature("games");
  return useQuery({ queryKey: ["games", "first-steps"], queryFn: api.games.firstSteps, enabled, retry: false });
}

/** The path and how far you are on it. */
export function useFirstSteps() {
  const { me } = useAuth();
  const enabled = useFeature("games") && !!me;
  const starters = useStarters();
  const mine = useQuery({ queryKey: ["games", "first-steps", "me", me?.id], queryFn: api.games.myFirstSteps, enabled, retry: false });
  const [ticked, setTicked] = useState(savedTicks);
  const tick = (step: "setup" | "watch") => {
    const next = [...new Set([...ticked, step])];
    setTicked(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage is off: the tick lasts until the page is left.
    }
  };
  const progress = mine.data ?? { starters: [], pending: [], listed: false, voted: false };
  const done = firstStepsDone({ ticked, starters: progress.starters.length, listed: progress.listed, voted: progress.voted });
  return { starters, steps: FIRST_STEPS, done, tick, progress, loading: enabled && mine.isPending };
}

/** One line pointing newcomers to First Steps, where they're likely to look. */
export function FirstStepsHint() {
  const starters = useStarters();
  if (!starters.data?.length) return null;
  return (
    <p>
      New to kaizo? Start with <Link to="/games/first-steps">First Steps</Link>.
    </p>
  );
}

/** On the page of a player who isn't on the list yet: the starter stars they've cleared. */
export function StarterProgress({ starters }: { starters: PlayerDetail["starters"] }) {
  const games = useFeature("games");
  if (!games || !starters.length) return null;
  const goal = GAMES.firstSteps.starters.six;
  return (
    <section>
      <h2>First Steps</h2>
      <p>
        {starters.length >= goal ? `Cleared ${starters.length} starter stars` : `${starters.length} of ${goal} starter stars cleared`} on{" "}
        <Link to="/games/first-steps">the way to the list</Link>.
      </p>
      <ul className="plain">
        {starters.map((s) => (
          <li key={s.id}>
            <Link to={`/stars/${s.slug}`}>{starTitle(s)}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

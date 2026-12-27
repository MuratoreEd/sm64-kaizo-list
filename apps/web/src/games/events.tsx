import { eventOpen, eventReward, type EventKind, type EventSlot, type EventTimes, type StarEvent } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { rememberReturnPath, useAuth } from "../auth";
import { useFeature } from "../features";
import { plural } from "../format";

/** The daily and weekly stars. Fails quietly while the API is older than the site, during a deploy. */
export function useEvents() {
  const enabled = useFeature("games");
  return useQuery({ queryKey: ["games", "events"], queryFn: api.games.events, enabled, retry: false, refetchInterval: 5 * 60_000 });
}

/** Your coins, season points and event submissions. */
export function useMyGames() {
  const { me } = useAuth();
  const games = useFeature("games");
  return useQuery({ queryKey: ["games", "me", me?.id], queryFn: api.games.me, enabled: !!me && games, retry: false });
}

/** The event a clear of this star would count for right now, if any. */
export function useOpenEvent(starId: number | null): StarEvent | undefined {
  const games = useFeature("games");
  const { data } = useEvents();
  if (!games || !data || starId === null) return undefined;
  const now = Date.now();
  return [...data.current, ...data.past].filter((e) => e.star.id === starId && eventOpen(e, now)).sort((a, b) => Number(b.kind === "weekly") - Number(a.kind === "weekly"))[0];
}

export const eventName = (e: { kind: EventKind }) => (e.kind === "daily" ? "daily star" : "weekly star");
export const slotName: Record<EventSlot, string> = { "": "", easy: "Easy", medium: "Medium", hard: "Hard" };

/** "20 coins and 2 season points" */
export function rewardText(e: Pick<StarEvent, "kind" | "star">) {
  const r = eventReward(e.kind, e.star.tier);
  return `${plural(r.coins, "coin")} and ${plural(r.points, "season point")}`;
}

/** "5 cleared it", "nobody yet" */
export const clearedBy = (e: StarEvent) => (e.entries.length ? `${e.entries.length} cleared it` : "nobody yet");

const localTime = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const formatLocal = (iso: string) => localTime.format(new Date(iso));
/** The UTC day an event started, as people name it: "5 Jan". */
export const formatDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function timeLeft(ms: number) {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes <= 0) return "over";
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h left`;
  return `${Math.floor(hours / 24)} days left`;
}

/** Time left, with the end in the visitor's own time on hover. */
export function Countdown({ event }: { event: Pick<EventTimes, "endsAt"> }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <time dateTime={event.endsAt} title={`Ends ${formatLocal(event.endsAt)}, your time`}>
      {timeLeft(Date.parse(event.endsAt) - now)}
    </time>
  );
}

/** What you can do about an event star: submit, wait, or nothing more. */
export function EventAction({ event, button = false }: { event: StarEvent; button?: boolean }) {
  const { me, loading } = useAuth();
  const mine = useMyGames();
  if (loading || (me && mine.isPending)) return null;
  const status = mine.data?.events[event.id];
  if (status === "approved") return <span className="event-done">Cleared</span>;
  if (status === "pending") return <span className="muted">Waiting for a mod</span>;
  const className = button ? "button" : undefined;
  if (!me)
    return (
      <Link to="/login" onClick={() => rememberReturnPath("/games/star")}>
        Log in to submit
      </Link>
    );
  return (
    <Link className={className} to={`/submit?star=${event.star.slug}`} aria-label={button ? undefined : `Submit your clear of ${event.star.stage} – ${event.star.name}`}>
      {button ? "Submit your clear" : "Submit"}
    </Link>
  );
}

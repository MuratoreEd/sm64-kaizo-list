import type { ActivityItem, StarSummary } from "@kaizo/shared";
import { formatPoints } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { api } from "./api";
import { formatHacks, formatTier, tierName } from "./format";
import { heroStyle } from "./headers";
import { tierStyle } from "./tiers";
import { youtubeId } from "./video";

/** The right-hand column appears only on screens wide enough to have room beside the list. */
export const RAIL_QUERY = "(min-width: 1500px)";

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const update = () => setMatches(m.matches);
    update();
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** Where a page can put something at the top of the rail (the list puts its star preview there). */
export const RailSlot = createContext<HTMLElement | null>(null);

/** Renders into the top of the rail, or nothing when the rail isn't shown. */
export function InRail({ children }: { children: ReactNode }) {
  const el = useContext(RailSlot);
  return el ? createPortal(children, el) : null;
}

// ---------- star preview ----------

/** A picture for a star: its header image, else its video's thumbnail. */
function starPicture(header: { url: string; focusX: number; focusY: number } | null | undefined, videoUrl: string | null | undefined) {
  if (header) return heroStyle(header);
  const id = videoUrl ? youtubeId(videoUrl) : null;
  return id ? heroStyle({ url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, focusX: 50, focusY: 50 }) : undefined;
}

export function StarPreview({ star }: { star: StarSummary }) {
  const detail = useQuery({ queryKey: ["star", star.slug], queryFn: () => api.star(star.slug) });
  const d = detail.data?.slug === star.slug ? detail.data : undefined;
  const firstClear = d?.records.find((r) => r.completionOrder === 1) ?? d?.records[0];
  const picture = d ? starPicture(d.headerImage, d.videoUrl) : undefined;
  return (
    <section className="star-preview" style={tierStyle(star.tier)} aria-label="Star preview">
      {/* Only stars with a picture get the picture block; the rest show their rank beside the title. */}
      {picture && (
        <Link to={`/stars/${star.slug}`} className="preview-picture" style={picture} tabIndex={-1} aria-hidden>
          <span className="preview-rank" title={tierName(star.tier)}>{formatTier(star.tier)}</span>
        </Link>
      )}
      <div className="preview-body">
        <h2 className={picture ? undefined : "with-rank"}>
          {!picture && <span className="preview-rank" title={tierName(star.tier)}>{formatTier(star.tier)}</span>}
          <Link to={`/stars/${star.slug}`}>
            <span className="stage">{star.stage}</span> {star.name}
          </Link>
        </h2>
        <p className="preview-facts">
          <span className="tier-chip">{tierName(star.tier)}</span>
          <span>{formatHacks(star.hacks)}</span>
          {star.anchor && <span className="anchor-badge">anchor</span>}
          {star.points !== null && <span>{formatPoints(star.points)} pts</span>}
        </p>
        <p className="preview-clears">
          {star.clearCount === 0 ? (
            "Not cleared yet."
          ) : (
            <>
              {star.clearCount === 1 ? "1 clear" : `${star.clearCount} clears`}
              {firstClear && (
                <>
                  , first by <Link to={`/players/${firstClear.player.slug}`}>{firstClear.player.displayName}</Link>
                </>
              )}
            </>
          )}
        </p>
        {d?.description && <p className="preview-description">{d.description}</p>}
        <p className="row preview-links">
          <Link to={`/stars/${star.slug}`}>Star page</Link>
          {d?.videoUrl && (
            <a href={d.videoUrl} target="_blank" rel="noreferrer">
              Watch the clear
            </a>
          )}
        </p>
      </div>
    </section>
  );
}

// ---------- recent activity ----------

const ago = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function timeAgo(iso: string) {
  const s = (Date.parse(iso) - Date.now()) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [["second", 60], ["minute", 60], ["hour", 24], ["day", 30], ["month", 12], ["year", Infinity]];
  let v = s;
  for (const [unit, size] of steps) {
    if (Math.abs(v) < size) return unit === "second" ? "just now" : ago.format(Math.round(v), unit);
    v /= size;
  }
  return "";
}

function StarRef({ star }: { star: ActivityItem["star"] }) {
  return (
    <Link to={`/stars/${star.slug}`} className="activity-star">
      {star.stage} – {star.name}
    </Link>
  );
}

function ActivityLine({ item }: { item: ActivityItem }) {
  switch (item.kind) {
    case "clear":
      return (
        <>
          <Link to={`/players/${item.player.slug}`} className="activity-player">
            {item.player.displayName}
          </Link>{" "}
          {item.debut ? "made it onto the list with" : "cleared"} <StarRef star={item.star} />
          {item.first && <span className="first-clear">First clear</span>}
        </>
      );
    case "star":
      return (
        <>
          New on the list: <StarRef star={item.star} /> at {tierName(item.star.tier)}
        </>
      );
    case "tier": {
      const up = item.to > item.from;
      return (
        <>
          <StarRef star={item.star} /> {up ? "moved up" : "moved down"} to {tierName(item.to)}{" "}
          <span className="muted">
            (was {tierName(item.from)}
            {item.byVotes ? ", by votes" : ""})
          </span>
        </>
      );
    }
  }
}

export function RecentActivity() {
  const query = useQuery({ queryKey: ["activity"], queryFn: api.activity, refetchInterval: 5 * 60_000 });
  return (
    <section className="activity">
      <h2>Recent activity</h2>
      {query.isPending ? (
        <p className="muted">Loading…</p>
      ) : query.isError ? (
        <p className="muted">
          Couldn’t load recent activity.{" "}
          <button className="link-button" onClick={() => query.refetch()} disabled={query.isFetching}>
            {query.isFetching ? "Trying again…" : "Try again"}
          </button>
        </p>
      ) : query.data.length === 0 ? (
        <p className="muted">New clears, new stars and tier changes will show up here.</p>
      ) : (
        <ol className="plain activity-list">
          {query.data.map((item, i) => (
            <li key={i} className={`activity-${item.kind}`} style={tierStyle(item.star.tier)}>
              <span className="tier-num" title={tierName(item.star.tier)}>
                {formatTier(item.star.tier)}
              </span>
              <p>
                <ActivityLine item={item} />
              </p>
              <time dateTime={item.at} title={new Date(item.at).toLocaleString()}>
                {timeAgo(item.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

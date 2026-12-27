import type { StarEvent } from "@kaizo/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAuth } from "../../auth";
import { formatTier, ordinal, plural, starTitle, tierName } from "../../format";
import { clearedBy, Countdown, EventAction, slotName, useEvents, useMyGames } from "../../games/events";
import { tierStyle } from "../../tiers";

/** The Games tab: what's on now, then the games that are always open. */
export function GamesPage() {
  const { me } = useAuth();
  const events = useEvents();
  const mine = useMyGames();
  const daily = events.data?.current.filter((e) => e.kind === "daily") ?? [];
  const weekly = events.data?.current.filter((e) => e.kind === "weekly") ?? [];
  const season = mine.data?.season;
  return (
    <>
      <div className="row spread games-head">
        <h1>Games</h1>
        {me && mine.data && season && (
          <p>
            <Link to="/account?tab=coins">{plural(mine.data.coins, "coin")}</Link>
            {" · "}
            <Link to="/games/season">{season.rank ? `${ordinal(season.rank)} this season` : "no season points yet"}</Link>
          </p>
        )}
      </div>
      {/* Hidden when it can't load: the rest of the page still works. */}
      {events.isPending ? (
        <p className="muted">Loading…</p>
      ) : (
        (daily.length > 0 || weekly.length > 0) && (
          <section>
            <h2>On now</h2>
            <ul className="plain games-list">
              {daily.map((e) => (
                <EventRow key={e.id} event={e} label="Today" />
              ))}
              {weekly.map((e) => (
                <EventRow key={e.id} event={e} label={`This week, ${slotName[e.slot].toLowerCase()}`} />
              ))}
            </ul>
            <p>
              <Link to="/games/star">How the daily and weekly stars work, and past ones</Link>
            </p>
          </section>
        )
      )}
      <section>
        <h2>Any time</h2>
        <ul className="plain games-list">
          <GameRow to="/games/roulette" name="Star roulette">
            Can’t decide what to play? Spin for a random star.
          </GameRow>
          {events.isSuccess && (
            <GameRow to="/games/season" name="Season board">
              Who has the most points from the daily and weekly stars.
            </GameRow>
          )}
        </ul>
      </section>
    </>
  );
}

function EventRow({ event, label }: { event: StarEvent; label: string }) {
  return (
    <li className="game-row event-row" style={tierStyle(event.star.tier)}>
      <span className="game-label">{label}</span>
      <span className="game-main">
        <span className="tier-num" title={tierName(event.star.tier)}>
          {formatTier(event.star.tier)}
        </span>{" "}
        <Link to={`/stars/${event.star.slug}`}>{starTitle(event.star)}</Link>
      </span>
      <span className="game-facts muted">
        <Countdown event={event} /> · {clearedBy(event)}
      </span>
      <span className="game-action">
        <EventAction event={event} />
      </span>
    </li>
  );
}

function GameRow({ to, name, children }: { to: string; name: string; children: ReactNode }) {
  return (
    <li className="game-row">
      <Link to={to} className="game-label">
        {name}
      </Link>
      <span className="game-wide muted">{children}</span>
    </li>
  );
}

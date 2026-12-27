import { eventClosesAt, eventOpen, GAMES, type StarEvent } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../../api";
import { QueryView } from "../../components";
import { formatTier, starTitle, tierName } from "../../format";
import { Countdown, EventAction, formatDay, formatLocal, rewardText, slotName, useEvents, useMyGames } from "../../games/events";
import { StarPreview } from "../../rail";
import { tierStyle } from "../../tiers";
import { useMyPlayer } from "../../useMyClears";

/** The daily star and the three weekly ones, who has cleared them, and past ones. */
export function EventStarPage() {
  const events = useEvents();
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Daily and weekly star</h1>
      <p className="event-intro">
        Everyone plays the same stars. Clear one while it’s on and submit it as usual, with the date. If you’ve cleared it before, beat it again and
        send a new video.
      </p>
      <QueryView query={events}>
        {({ current, past }) => {
          const daily = current.filter((e) => e.kind === "daily");
          const weekly = current.filter((e) => e.kind === "weekly");
          return (
            <>
              <section>
                <h2>Today</h2>
                {daily.length === 0 && <p className="muted">There’s no daily star right now.</p>}
                <div className="event-cards">
                  {daily.map((e) => (
                    <EventCard key={e.id} event={e} main />
                  ))}
                </div>
              </section>
              <section>
                <h2>This week</h2>
                {weekly.length === 0 && <p className="muted">There are no weekly stars right now.</p>}
                <div className="event-cards">
                  {weekly.map((e) => (
                    <EventCard key={e.id} event={e} />
                  ))}
                </div>
              </section>
              <PastStars events={past} />
            </>
          );
        }}
      </QueryView>
      <details className="card how-points">
        <summary>How it works</summary>
        <p>
          A new daily star comes at 00:00 UTC: tier 1 or 2 on weekdays, tier 3 at the weekend. Three weekly stars come on Mondays: an easy, a medium
          and a hard one. Go for any or all of them.
        </p>
        <p>
          You can submit until {GAMES.submitGraceHours} hours after a star ends. It doesn’t matter how long a mod takes to approve it. Add the date you
          cleared it, or it won’t count.
        </p>
        <p>
          You get coins for your account, and points on the <Link to="/games/season">season board</Link>. Harder stars give more points. Beating a star
          again doesn’t add a second clear, and none of this changes the main leaderboard.
        </p>
      </details>
    </>
  );
}

function EventCard({ event, main = false }: { event: StarEvent; main?: boolean }) {
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const mine = useMyGames();
  const player = useMyPlayer();
  const star = stars.data?.find((s) => s.id === event.star.id);
  const clearedBefore = !mine.data?.events[event.id] && player.data?.records.some((r) => r.star.id === event.star.id);
  return (
    <article className="event-card">
      <p className="row spread event-when">
        <strong>{slotName[event.slot] || formatDay(event.startsAt)}</strong>
        <span className="muted">
          <Countdown event={event} />
        </span>
      </p>
      {star ? <StarPreview star={star} /> : <Link to={`/stars/${event.star.slug}`}>{starTitle(event.star)}</Link>}
      <p className="muted event-reward">{rewardText(event)}</p>
      {clearedBefore && <p className="small-inline">You’ve cleared this one before. Beat it again to get the reward.</p>}
      <p>
        <EventAction event={event} button={main} />
      </p>
      <h3>Cleared by</h3>
      <Entries event={event} />
    </article>
  );
}

function Entries({ event }: { event: StarEvent }) {
  if (!event.entries.length) return <p className="muted">Nobody yet.</p>;
  return (
    <ol className="records">
      {event.entries.map((e) => (
        <li key={e.player.slug}>
          <Link to={`/players/${e.player.slug}`}>{e.player.displayName}</Link>
          {e.videoUrl && (
            <>
              {" · "}
              <a href={e.videoUrl}>video</a>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

function PastStars({ events }: { events: StarEvent[] }) {
  const now = Date.now();
  if (!events.length) return null;
  return (
    <section>
      <h2>Past stars</h2>
      <table className="list">
        <thead>
          <tr>
            <th>When</th>
            <th className="num">Tier</th>
            <th>Star</th>
            <th>Cleared by</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id} style={tierStyle(e.star.tier)}>
              <td className="event-date">
                {formatDay(e.startsAt)}
                <span className="muted small-inline">{e.kind === "daily" ? " daily" : ` weekly, ${slotName[e.slot].toLowerCase()}`}</span>
              </td>
              <td className="num">
                <span className="tier-num" title={tierName(e.star.tier)}>
                  {formatTier(e.star.tier)}
                </span>
              </td>
              <td>
                <Link to={`/stars/${e.star.slug}`}>{starTitle(e.star)}</Link>
                {eventOpen(e, now) && (
                  <div className="small-inline">
                    <EventAction event={e} /> <span className="muted">· open until {formatLocal(eventClosesAt(e))}</span>
                  </div>
                )}
              </td>
              <td>
                {e.entries.length === 0 ? (
                  <span className="muted">nobody</span>
                ) : (
                  e.entries.map((x, i) => (
                    <span key={x.player.slug}>
                      {i > 0 && ", "}
                      <Link to={`/players/${x.player.slug}`}>{x.player.displayName}</Link>
                    </span>
                  ))
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

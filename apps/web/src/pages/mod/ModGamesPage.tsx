import type { EventPick } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, starTitle } from "../../format";
import { formatDay, slotName } from "../../games/events";
import { useEdit } from "../../mod/useEdit";
import { StarChooser } from "../../StarChooser";
import { tierStyle } from "../../tiers";

export function ModGamesPage() {
  return (
    <RequireRole role="mod">
      <EventPicks />
    </RequireRole>
  );
}

function EventPicks() {
  const query = useQuery({ queryKey: ["mod", "events"], queryFn: api.mod.events });
  return (
    <>
      <h1>Daily and weekly stars</h1>
      <p className="muted">
        The site picks these at random about a week ahead. Only mods can see the ones that haven’t started, so keep them to yourself. You can swap one
        until someone submits a clear for it.
      </p>
      <QueryView query={query}>
        {(events) => (
          <ul className="plain history">
            {events.map((e) => (
              <Pick key={e.id} event={e} />
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}

function Pick({ event }: { event: EventPick }) {
  const [choosing, setChoosing] = useState(false);
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars, enabled: choosing });
  const swap = useEdit((starId: number | null) => api.mod.setEvent(event.id, starId), () => setChoosing(false));
  const running = Date.parse(event.startsAt) <= Date.now();
  return (
    <li>
      <div className="row spread">
        <span style={tierStyle(event.star.tier)}>
          <strong>
            {formatDay(event.startsAt)} {event.kind}
            {event.slot && `, ${slotName[event.slot].toLowerCase()}`}
          </strong>
          {running && <span className="chip small">on now</span>}{" "}
          <span className="tier-num">{formatTier(event.star.tier)}</span> <Link to={`/stars/${event.star.slug}`}>{starTitle(event.star)}</Link>
          {event.pickedBy && <span className="muted small-inline"> · picked by {event.pickedBy}</span>}
        </span>
        {event.taken ? (
          <span className="muted small-inline">has submissions</span>
        ) : (
          <span className="row">
            <button className="secondary small" disabled={swap.isPending} onClick={() => swap.mutate(null)}>
              Another random one
            </button>
            <button className="secondary small" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)}>
              {choosing ? "Cancel" : "Choose…"}
            </button>
          </span>
        )}
      </div>
      {choosing && list.data && <StarChooser list={list.data} chosen={null} onChoose={(id) => id !== null && swap.mutate(id)} />}
      {swap.isError && <p className="error">{swap.error.message}</p>}
    </li>
  );
}

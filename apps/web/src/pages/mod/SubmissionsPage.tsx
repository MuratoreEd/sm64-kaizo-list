import { HACK_LINK_TIER, type HackClear, type PlayerSummary, type SubmissionForReview, type SubmissionStatus } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole, useAuth } from "../../auth";
import { Avatar, PlayerPicker, identityLabel, QueryView, TierSelect } from "../../components";
import { formatTier, plural, tierName } from "../../format";
import { eventName } from "../../games/events";
import { tierStyle } from "../../tiers";
import { VoteText } from "../../TierVote";
import { HackPicker } from "../../mod/HackPicker";
import { useEdit } from "../../mod/useEdit";
import { VideoEmbed } from "../../video";

export function SubmissionsPage() {
  return (
    <RequireRole role="mod">
      <Submissions />
    </RequireRole>
  );
}

function Submissions() {
  const [status, setStatus] = useState<SubmissionStatus>("pending");
  const query = useQuery({ queryKey: ["submissions", status], queryFn: () => api.submissions(status) });
  return (
    <>
      <h1>Submissions</h1>
      <div className="tabs">
        {(["pending", "approved", "rejected"] as const).map((s) => (
          <button key={s} className={s === status ? "tab active" : "tab"} onClick={() => setStatus(s)}>
            {s}
          </button>
        ))}
      </div>
      <QueryView query={query}>
        {(subs) =>
          subs.length === 0 ? (
            <p className="muted">No {status} submissions.</p>
          ) : (
            <ul className="plain stack">
              {subs.map((s) => (
                <Review key={s.id} sub={s} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}

function Review({ sub }: { sub: SubmissionForReview }) {
  const { me } = useAuth();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [existing, setExisting] = useState<PlayerSummary | null>(null);
  // A proposed new star: the mod can fix its details before approving.
  const proposal = sub.status === "pending" && !sub.star ? sub.newStar : null;
  const [stage, setStage] = useState(sub.newStar?.stage ?? "");
  const [name, setName] = useState(sub.newStar?.name ?? "");
  const [tier, setTier] = useState(sub.newStar ? String(sub.newStar.tier) : "");
  const [hacks, setHacks] = useState(sub.newStar?.hacks ?? []);
  const addsClear = !sub.newStar || sub.newStar.ownClear;
  // A full-hack clear: the mod unticks any star the run doesn't show.
  const [unticked, setUnticked] = useState<Set<number>>(new Set());
  const ticked = sub.hackClear?.stars.filter((s) => !unticked.has(s.star.id)).map((s) => s.star.id);
  const approve = useEdit(() =>
    api.approveSubmission(
      sub.id,
      existing?.id,
      proposal ? { stage: stage.trim(), name: name.trim(), tier: Number(tier), hacks } : undefined,
      ticked,
    ),
  );
  const reject = useEdit(() => api.rejectSubmission(sub.id, reason.trim()));
  const ownSubmission = sub.user.id === me?.id && me.role !== "admin";
  const error = approve.error ?? reject.error;

  return (
    <li className="card stack">
      <div className="row spread">
        <span>
          {sub.hackClear ? (
            <>
              <strong>{sub.hackClear.hack.name ?? sub.hackClear.hack.abbreviation}</strong>
              <span className="muted"> · {plural(sub.hackClear.stars.length, "star")}</span>
              <span className="chip small">full hack</span>
            </>
          ) : sub.star ? (
            <>
              <Link to={`/stars/${sub.star.slug}`}>
                <strong>
                  {sub.star.stage} – {sub.star.name}
                </strong>
              </Link>
              <span className="muted"> · tier {formatTier(sub.star.tier)}</span>
            </>
          ) : (
            <>
              <strong>
                {sub.newStar?.stage} – {sub.newStar?.name}
              </strong>
              <span className="muted"> · suggested tier {formatTier(sub.newStar?.tier ?? null)}</span>
            </>
          )}
          {sub.newStar && <span className="chip small">new star</span>}
          {sub.event && <span className="chip small">{eventName(sub.event)}</span>}
        </span>
        <span className="muted">{sub.createdAt.slice(0, 10)}</span>
      </div>
      {sub.event?.repeat && (
        <p>They’ve cleared this before, so check that the video is new. Approving counts for the event and adds no second clear.</p>
      )}
      {!sub.hackClear && !sub.event?.repeat && (
        <p className="small-inline">
          Tier vote: {sub.vote ? <VoteText vote={sub.vote} /> : <span className="muted">no opinion</span>}
          {sub.vote && <span className="muted"> (counted once the clear is approved)</span>}
        </p>
      )}
      <div className="row">
        <span className="with-avatar">
          <Avatar url={sub.user.avatarUrl} name={sub.user.displayName} />
          {sub.player ? (
            <Link to={`/players/${sub.player.slug}`}>{sub.player.displayName}</Link>
          ) : !addsClear ? (
            <span>{sub.user.displayName}</span>
          ) : (
            <span>
              New player: <strong>{sub.newPlayerName}</strong>
            </span>
          )}
        </span>
        <span className="muted small-inline">
          account {sub.user.displayName} ({sub.user.identities.map(identityLabel).join(", ")})
        </span>
      </div>
      {proposal && (
        <span className="muted small-inline">
          {proposal.ownClear
            ? "The video is their own clear: approving adds the star and their clear."
            : "The video isn't their clear: approving adds the star only, with the video as its showcase."}
        </span>
      )}
      {sub.hackClear ? (
        <HackRun
          run={sub.hackClear}
          pending={sub.status === "pending"}
          unticked={unticked}
          onToggle={(id) =>
            setUnticked((u) => {
              const next = new Set(u);
              if (!next.delete(id)) next.add(id);
              return next;
            })
          }
        />
      ) : sub.videoUrl ? (
        <VideoEmbed url={sub.videoUrl} />
      ) : (
        <p>
          <strong>No video.</strong> Their explanation: <span className="note">“{sub.noVideoReason}”</span>
        </p>
      )}
      {sub.achievedAt && <span className="muted">Cleared {sub.achievedAt}</span>}
      {sub.note && <p className="note">“{sub.note}”</p>}

      {sub.status === "pending" ? (
        <>
          {proposal && (
            <div className="new-star-fields">
              <label>
                Stage
                <input value={stage} onChange={(e) => setStage(e.target.value)} required maxLength={100} />
              </label>
              <label>
                Star name
                <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={150} />
              </label>
              <label>
                Tier
                <TierSelect value={tier} onChange={setTier} />
              </label>
              <div className="full">
                Hack(s)
                <HackPicker value={hacks} onChange={setHacks} />
              </div>
            </div>
          )}
          {!sub.player && addsClear && (
            <div className="muted small-inline">
              {existing ? (
                <>
                  Will be added to existing player <strong>{existing.displayName}</strong> and link their account.{" "}
                  <button className="link-button" onClick={() => setExisting(null)}>
                    create “{sub.newPlayerName}” instead
                  </button>
                </>
              ) : (
                <>
                  Approving creates the player “{sub.newPlayerName}” and links their account to it. Same person as someone already
                  on the list?
                  <PlayerPicker onPick={setExisting} placeholder="Pick the existing player instead…" />
                </>
              )}
            </div>
          )}
          {rejecting ? (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                reject.mutate(undefined);
              }}
            >
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Reason (shown to them)" autoFocus />
              <button type="submit" className="danger" disabled={reject.isPending}>
                Reject
              </button>
              <button type="button" className="secondary" onClick={() => setRejecting(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <div className="row">
              <button
                disabled={approve.isPending || ownSubmission || ticked?.length === 0}
                title={ownSubmission ? "Another mod has to approve your own submission" : undefined}
                onClick={() => approve.mutate(undefined)}
              >
                {ticked ? `Approve ${plural(ticked.length, "star")}` : "Approve"}
              </button>
              <button className="secondary" onClick={() => setRejecting(true)}>
                Reject…
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="muted small-inline">
          {sub.status} by {sub.decidedBy?.displayName ?? "?"} on {sub.decidedAt?.slice(0, 10)}
          {sub.reason && <> · “{sub.reason}”</>}
        </p>
      )}
      {error && <p className="error">{error.message}</p>}
    </li>
  );
}

/**
 * A full-hack run for review: the video parts, then the stars it covers, the required links (spot
 * checks and stars from HACK_LINK_TIER up) first. While pending, each star has a tick box.
 */
function HackRun({
  run,
  pending,
  unticked,
  onToggle,
}: {
  run: HackClear;
  pending: boolean;
  unticked: Set<number>;
  onToggle: (starId: number) => void;
}) {
  const required = (s: HackClear["stars"][number]) => s.spotCheck || s.star.tier >= HACK_LINK_TIER;
  const sorted = [...run.stars].sort((a, b) => Number(required(b)) - Number(required(a)));
  return (
    <div className="stack">
      {run.videoUrls.length === 1 ? (
        <VideoEmbed url={run.videoUrls[0]!} />
      ) : (
        <ol>
          {run.videoUrls.map((u, i) => (
            <li key={i}>
              <a href={u} target="_blank" rel="noreferrer">
                Part {i + 1}
              </a>
            </li>
          ))}
        </ol>
      )}
      <span className="muted small-inline">
        Check the linked times first: the <strong>spot checks</strong> were picked at random for them, and every star from{" "}
        {tierName(HACK_LINK_TIER)} up needs a link. {pending && "Untick any star the run doesn't show."}
      </span>
      <ul className="plain hack-run-stars">
        {sorted.map((s) => {
          const line = (
            <span className="hack-run-line">
              <span style={tierStyle(s.star.tier)}>
                <span className="tier-num">{formatTier(s.star.tier)}</span>{" "}
                <Link to={`/stars/${s.star.slug}`}>
                  {s.star.stage} – {s.star.name}
                </Link>
              </span>
              {s.spotCheck && <span className="chip small">spot check</span>}
              {s.videoUrl ? (
                <a href={s.videoUrl} target="_blank" rel="noreferrer">
                  timed link
                </a>
              ) : (
                <span className="muted small-inline">in the full run</span>
              )}
              {s.approved === false && <span className="muted small-inline">not added</span>}
            </span>
          );
          return (
            <li key={s.star.id}>
              {pending ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!unticked.has(s.star.id)}
                    onChange={() => onToggle(s.star.id)}
                    aria-label={`Add ${s.star.stage} – ${s.star.name}`}
                  />
                  {line}
                </label>
              ) : (
                line
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

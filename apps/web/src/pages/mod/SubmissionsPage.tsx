import type { PlayerSummary, SubmissionForReview, SubmissionStatus } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole, useAuth } from "../../auth";
import { Avatar, PlayerPicker, PROVIDER_LABEL, QueryView } from "../../components";
import { formatTier } from "../../format";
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
      <h1>Clear submissions</h1>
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
  const approve = useEdit(() => api.approveSubmission(sub.id, existing?.id));
  const reject = useEdit(() => api.rejectSubmission(sub.id, reason.trim()));
  const ownSubmission = sub.user.id === me?.id && me.role !== "admin";
  const error = approve.error ?? reject.error;

  return (
    <li className="card stack">
      <div className="row spread">
        <span>
          <Link to={`/stars/${sub.star.slug}`}>
            <strong>
              #{sub.star.position} {sub.star.stage} – {sub.star.name}
            </strong>
          </Link>
          <span className="muted"> · tier {formatTier(sub.star.tier)}</span>
        </span>
        <span className="muted">{sub.createdAt.slice(0, 10)}</span>
      </div>
      <div className="row">
        <span className="with-avatar">
          <Avatar url={sub.user.avatarUrl} name={sub.user.displayName} />
          {sub.player ? (
            <Link to={`/players/${sub.player.slug}`}>{sub.player.displayName}</Link>
          ) : (
            <span>
              New player: <strong>{sub.newPlayerName}</strong>
            </span>
          )}
        </span>
        <span className="muted small-inline">
          account {sub.user.displayName} ({sub.user.identities.map((i) => `${PROVIDER_LABEL[i.provider]}: ${i.username}`).join(", ")})
        </span>
      </div>
      <VideoEmbed url={sub.videoUrl} />
      {sub.achievedAt && <span className="muted">Cleared {sub.achievedAt}</span>}
      {sub.note && <p className="note">“{sub.note}”</p>}

      {sub.status === "pending" ? (
        <>
          {!sub.player && (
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
                disabled={approve.isPending || ownSubmission}
                title={ownSubmission ? "Another mod has to approve your own submission" : undefined}
                onClick={() => approve.mutate(undefined)}
              >
                Approve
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

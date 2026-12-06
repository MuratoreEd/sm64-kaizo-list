import type { ClaimStatus } from "@kaizo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole, useAuth } from "../../auth";
import { Avatar, PROVIDER_LABEL, QueryView } from "../../components";

export function ClaimsPage() {
  return (
    <RequireRole role="mod">
      <Claims />
    </RequireRole>
  );
}

function Claims() {
  const [status, setStatus] = useState<ClaimStatus>("pending");
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["claims", status], queryFn: () => api.claims(status) });
  const done = () => queryClient.invalidateQueries({ queryKey: ["claims"] });
  const approve = useMutation({ mutationFn: api.approveClaim, onSuccess: done });
  const reject = useMutation({ mutationFn: (id: number) => api.rejectClaim(id, ""), onSuccess: done });
  const error = approve.error ?? reject.error;

  return (
    <>
      <h1>Player claims</h1>
      <div className="tabs">
        {(["pending", "approved", "rejected"] as const).map((s) => (
          <button key={s} className={s === status ? "tab active" : "tab"} onClick={() => setStatus(s)}>
            {s}
          </button>
        ))}
      </div>
      {error && <p className="error">{error.message}</p>}
      <QueryView query={query}>
        {(claims) =>
          claims.length === 0 ? (
            <p className="muted">No {status} claims.</p>
          ) : (
            <ul className="plain stack">
              {claims.map((c) => (
                <li key={c.id} className="card">
                  <div className="row spread">
                    <span className="with-avatar">
                      <Avatar url={c.user.avatarUrl} name={c.user.displayName} />
                      <strong>{c.user.displayName}</strong>
                      <span className="muted">
                        ({c.user.identities.map((i) => `${PROVIDER_LABEL[i.provider]}: ${i.username}`).join(", ")})
                      </span>
                    </span>
                    <span className="muted">{c.createdAt.slice(0, 10)}</span>
                  </div>
                  <p>
                    claims to be <Link to={`/players/${c.player.slug}`}>{c.player.displayName}</Link>{" "}
                    <span className="muted">({c.playerClearCount} clears)</span>
                  </p>
                  {c.currentOwner && (
                    <p className="warning">Currently linked to {c.currentOwner.displayName}. Approving moves it.</p>
                  )}
                  {c.note && <p className="note">“{c.note}”</p>}
                  {status === "pending" && (
                    <div className="row">
                      <button
                        onClick={() => approve.mutate(c.id)}
                        disabled={approve.isPending || (c.user.id === me?.id && me.role !== "admin")}
                        title={c.user.id === me?.id ? "Another mod has to approve your own claim" : undefined}
                      >
                        Approve
                      </button>
                      <button className="secondary" onClick={() => reject.mutate(c.id)} disabled={reject.isPending}>
                        Reject
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}

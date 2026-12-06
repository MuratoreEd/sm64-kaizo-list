import type { ArchivedStar } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { formatTier } from "../../format";
import { useEdit } from "../../mod/useEdit";

export function ArchivedStarsPage() {
  return (
    <RequireRole role="mod">
      <Archived />
    </RequireRole>
  );
}

function Archived() {
  const query = useQuery({ queryKey: ["archived-stars"], queryFn: api.mod.archivedStars });
  return (
    <>
      <h1>Archived stars</h1>
      <p className="muted">Stars removed from the list. Their clears are kept; restoring puts them back in tier order.</p>
      <QueryView query={query}>
        {(stars) =>
          stars.length === 0 ? (
            <p className="muted">Nothing archived.</p>
          ) : (
            <ul className="plain stack">
              {stars.map((s) => (
                <Row key={s.id} star={s} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}

function Row({ star }: { star: ArchivedStar }) {
  const restore = useEdit(() => api.mod.restoreStar(star.id));
  return (
    <li className="card row spread">
      <span>
        <Link to={`/stars/${star.slug}`}>
          {star.stage} – {star.name}
        </Link>
        <span className="muted">
          {" "}
          · tier {formatTier(star.tier)} · archived {star.archivedAt.slice(0, 10)}
        </span>
      </span>
      <span className="row">
        {restore.isError && <span className="error">{restore.error.message}</span>}
        <button className="secondary" disabled={restore.isPending} onClick={() => restore.mutate(undefined)}>
          Restore
        </button>
      </span>
    </li>
  );
}

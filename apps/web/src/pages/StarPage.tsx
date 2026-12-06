import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { QueryView } from "../components";
import { formatTier, starTitle } from "../format";

export function StarPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["star", slug], queryFn: () => api.star(slug) });
  return (
    <QueryView query={query}>
      {(star) => (
        <>
          <p className="muted">
            <Link to="/">← List</Link> · #{star.position}
          </p>
          <h1>{starTitle(star)}</h1>
          <p>
            {star.hacks.map((h) => h.name ?? h.abbreviation).join(" / ")}
            <span className="muted"> · Tier {formatTier(star.tier)}</span>
          </p>
          {star.videoUrl && (
            <p>
              <a href={star.videoUrl}>Showcase video</a>
            </p>
          )}
          {star.description && <p className="description">{star.description}</p>}
          <h2>Completions ({star.records.length})</h2>
          {star.records.length === 0 ? (
            <p className="muted">Nobody has cleared this yet.</p>
          ) : (
            <ol className="records">
              {star.records.map((r) => (
                <li key={r.id}>
                  <Link to={`/players/${r.player.slug}`}>{r.player.displayName}</Link>
                  {r.videoUrl && (
                    <>
                      {" "}
                      · <a href={r.videoUrl}>video</a>
                    </>
                  )}
                  {r.achievedAt && <span className="muted"> · {r.achievedAt}</span>}
                </li>
              ))}
            </ol>
          )}
          {star.sourceUrl && (
            <p className="muted small">
              Imported from <a href={star.sourceUrl}>the Kaizo 64 Archive</a>.
            </p>
          )}
        </>
      )}
    </QueryView>
  );
}

import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { QueryView } from "../components";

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
          <h1>{star.name}</h1>
          <p>
            {star.hack.url ? <a href={star.hack.url}>{star.hack.name}</a> : star.hack.name}
            {star.hack.creators && <span className="muted"> by {star.hack.creators}</span>}
            {star.points != null && <span className="muted"> · {star.points} pts</span>}
          </p>
          {star.description && <p>{star.description}</p>}
          {star.videoUrl && (
            <p>
              <a href={star.videoUrl}>Showcase video</a>
            </p>
          )}
          <h2>Clears ({star.records.length})</h2>
          {star.records.length === 0 ? (
            <p className="muted">Nobody has cleared this yet.</p>
          ) : (
            <ol className="records">
              {star.records.map((r) => (
                <li key={r.id}>
                  <Link to={`/players/${r.player.slug}`}>{r.player.displayName}</Link>
                  {r.achievedAt && <span className="muted"> · {r.achievedAt}</span>}
                  {r.videoUrl && (
                    <>
                      {" "}
                      · <a href={r.videoUrl}>video</a>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </QueryView>
  );
}

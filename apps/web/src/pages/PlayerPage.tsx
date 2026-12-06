import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { QueryView } from "../components";

export function PlayerPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["player", slug], queryFn: () => api.player(slug) });
  return (
    <QueryView query={query}>
      {(player) => (
        <>
          <h1>
            {player.displayName}
            {player.country && <span className="muted"> ({player.country})</span>}
          </h1>
          <h2>Clears ({player.records.length})</h2>
          <ul className="records">
            {player.records.map((r) => (
              <li key={r.id}>
                #{r.star.position} <Link to={`/stars/${r.star.slug}`}>{r.star.name}</Link>
                {r.achievedAt && <span className="muted"> · {r.achievedAt}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </QueryView>
  );
}

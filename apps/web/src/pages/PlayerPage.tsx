import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { QueryView } from "../components";
import { formatTier, starTitle } from "../format";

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
          <h2>Completions ({player.records.length})</h2>
          <table className="list">
            <tbody>
              {player.records.map((r) => (
                <tr key={r.id}>
                  <td className="num">#{r.star.position}</td>
                  <td>
                    <Link to={`/stars/${r.star.slug}`}>{starTitle(r.star)}</Link>
                    {r.videoUrl && (
                      <>
                        {" "}
                        · <a href={r.videoUrl}>video</a>
                      </>
                    )}
                  </td>
                  <td className="num">{formatTier(r.star.tier)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </QueryView>
  );
}

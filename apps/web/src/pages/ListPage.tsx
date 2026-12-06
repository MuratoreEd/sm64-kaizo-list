import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api";
import { QueryView } from "../components";
import { formatHacks, formatTier } from "../format";

export function ListPage() {
  const query = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  return (
    <>
      <h1>The List</h1>
      <QueryView query={query}>
        {(stars) =>
          stars.length === 0 ? (
            <p className="muted">No stars yet.</p>
          ) : (
            <table className="list">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Star</th>
                  <th>Hack</th>
                  <th className="num">Tier</th>
                  <th className="num">Clears</th>
                </tr>
              </thead>
              <tbody>
                {stars.map((s) => (
                  <tr key={s.id}>
                    <td className="num">{s.position}</td>
                    <td>
                      <Link to={`/stars/${s.slug}`}>
                        <span className="stage">{s.stage}</span> – {s.name}
                      </Link>
                    </td>
                    <td className="hack">{formatHacks(s.hacks)}</td>
                    <td className="num">{formatTier(s.tier)}</td>
                    <td className="num">{s.clearCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </QueryView>
    </>
  );
}

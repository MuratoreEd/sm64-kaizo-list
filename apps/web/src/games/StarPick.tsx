import type { StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { StarPreview } from "../rail";

/** A star to go and play: its card, where to get the hack, and a way to submit it. */
export function StarPick({ star, cleared }: { star: StarSummary; cleared: boolean }) {
  const { me } = useAuth();
  // The same request the preview card makes, so it costs nothing extra.
  const detail = useQuery({ queryKey: ["star", star.slug], queryFn: () => api.star(star.slug) });
  return (
    <>
      <StarPreview star={star} />
      <p className="row roulette-links">
        {(detail.data?.downloads ?? []).map((d) => (
          <a key={d.url} href={d.url}>
            Download {d.name}
          </a>
        ))}
        {me && !cleared && <Link to={`/submit?star=${star.slug}`}>Submit your clear</Link>}
      </p>
    </>
  );
}

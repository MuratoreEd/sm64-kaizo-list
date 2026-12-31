import type { CapKey } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api";
import { useFeature } from "../features";

/** What players wear from the coin shop, by player slug. One request for the whole site; names show without it. */
function useLooks() {
  const enabled = useFeature("games");
  const { data } = useQuery({ queryKey: ["games", "looks"], queryFn: api.games.looks, enabled, retry: false, staleTime: 5 * 60_000 });
  return enabled ? data : undefined;
}
export const useLook = (slug: string) => useLooks()?.[slug];

/** A player's name with their cap, linking to their page. Just the name for an account without a player. */
export function PlayerLink({ player, className }: { player: { slug: string | null; displayName: string }; className?: string }) {
  const cap = useLooks()?.[player.slug ?? ""]?.cap;
  if (!player.slug) return <>{player.displayName}</>;
  return (
    <Link to={`/players/${player.slug}`} className={className}>
      {player.displayName}
      {cap && (
        <>
          {" "}
          <Cap cap={cap} />
        </>
      )}
    </Link>
  );
}

export const CAP_NAME: Record<CapKey, string> = {
  wing: "Wing cap",
  metal: "Metal cap",
  vanish: "Vanish cap",
  crown: "Season crown",
  key: "Bowser’s key",
  shell: "First Steps shell",
};

/** Flat facets of [points, colour], drawn on a 24×24 grid with an outline so they hold up at 16px in both themes. */
const DOME = { left: "3,15 5,9 9,5 10,15", middle: "10,15 9,5 15,5 16,15", right: "16,15 15,5 19,9 20,15", brim: "1,15 22,15 23,18 12,20 2,18" };
const cap = (left: string, middle: string, right: string, brim: string): [string, string][] => [
  [DOME.left, left],
  [DOME.middle, middle],
  [DOME.right, right],
  [DOME.brim, brim],
];
const FACETS: Record<CapKey, [string, string][]> = {
  wing: [...cap("#e0405a", "#c02040", "#8f1730", "#a51b37"), ["13,12 23,2 23,7 21,11 17,14", "#ffffff"], ["13,12 23,7 21,11 17,14", "#cfd6e4"]],
  metal: cap("#eef1f6", "#b4bdcc", "#7c879b", "#94a0b3"),
  vanish: cap("#e3f4ff99", "#b9dcf599", "#8fb9dd99", "#a6cdec99"),
  crown: [["2,6 8,13 3,19", "#ffdf73"], ["12,3 17,13 21,19 3,19 8,13", "#ffcf33"], ["22,6 21,19 16,13", "#d99a00"], ["3,19 21,19 20,22 4,22", "#b07800"]],
  key: [["4,3 10,1 14,5 12,11 6,13 2,9", "#d9a441"], ["6,5 9,4 11,6 10,9 7,10 5,8", "#5a3300"], ["10,11 13,9 23,19 20,22", "#b07800"], ["17,19 20,16 23,19 20,22", "#ffdf73"]],
  shell: [["2,15 6,7 12,4 10,15", "#58b981"], ["10,15 12,4 18,7 17,15", "#2e9e5b"], ["17,15 18,7 22,15", "#1f7241"], ["1,15 23,15 21,20 3,20", "#f3ead2"]],
};

/** A cap's picture. The name is in its tooltip; screen readers skip it, since it says nothing about the player's clears. */
export function Cap({ cap, size = 16 }: { cap: CapKey; size?: number }) {
  const facets = FACETS[cap];
  if (!facets) return null; // one this version of the site doesn't know
  return (
    <svg className={`cap cap-${cap}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <title>{CAP_NAME[cap]}</title>
      {facets.map(([points], i) => (
        <polygon key={`o${i}`} points={points} className="cap-outline" />
      ))}
      {facets.map(([points, fill], i) => (
        <polygon key={i} points={points} fill={fill} />
      ))}
    </svg>
  );
}

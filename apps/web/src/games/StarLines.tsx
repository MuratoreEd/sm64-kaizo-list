import type { StarSummary } from "@kaizo/shared";
import { useState } from "react";
import { Link } from "react-router";
import { formatHacks, formatTier, plural, starTitle, tierName } from "../format";
import { tierStyle } from "../tiers";

const FIRST = 12;

/** A short list of stars to choose from, with the ones you've cleared marked. */
export function StarLines({ stars, cleared }: { stars: StarSummary[]; cleared: ReadonlySet<number> }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="plain star-lines">
        {(all ? stars : stars.slice(0, FIRST)).map((s) => (
          <li key={s.id} style={tierStyle(s.tier)}>
            <span className="tier-num" title={tierName(s.tier)}>
              {formatTier(s.tier)}
            </span>
            <span className="star-line-name">
              <Link to={`/stars/${s.slug}`}>{starTitle(s)}</Link> <span className="muted">{formatHacks(s.hacks)}</span>
            </span>
            <span className="star-line-facts muted">{cleared.has(s.id) ? <strong>Cleared</strong> : plural(s.clearCount, "clear")}</span>
          </li>
        ))}
      </ul>
      {!all && stars.length > FIRST && (
        <button className="link-button" onClick={() => setAll(true)}>
          Show all {stars.length}
        </button>
      )}
    </>
  );
}

import type { StarSummary } from "@kaizo/shared";
import { useMemo, useState } from "react";
import { formatHacks, formatTier } from "./format";
import { HackFilter } from "./HackFilter";
import { allHacks, starMatcher } from "./starFilter";
import { tierStyle } from "./tiers";

/** Most search results listed at once; type more to narrow it down. */
const PICKER_RESULTS = 20;

/**
 * Picks a star by searching (stage, name or hack) and an optional hack filter, never one long
 * dropdown. Runs on the loaded list: no requests.
 */
export function StarChooser({ list, chosen, onChoose }: { list: StarSummary[]; chosen: number | null; onChoose: (id: number | null) => void }) {
  const [search, setSearch] = useState("");
  const [hack, setHack] = useState("");
  const hackOptions = useMemo(() => allHacks(list), [list]);
  const filtering = search.trim() !== "" || hack !== "";
  const matches = useMemo(() => (filtering ? list.filter(starMatcher(search, hack)) : []), [list, filtering, search, hack]);
  const picked = list.find((s) => s.id === chosen);

  if (picked)
    return (
      <div className="stack star-chooser">
        <span>Star</span>
        <div className="row chosen-star" style={tierStyle(picked.tier)}>
          <span className="tier-num">{formatTier(picked.tier)}</span>
          <strong>
            {picked.stage} – {picked.name}
          </strong>
          <span className="muted">{formatHacks(picked.hacks)}</span>
          <button type="button" className="secondary tiny" onClick={() => onChoose(null)}>
            Change
          </button>
        </div>
      </div>
    );

  return (
    <div className="stack star-chooser">
      <span>Star</span>
      <div className="row list-filters">
        <input
          type="search"
          className="star-search"
          placeholder="Search stars or hacks…"
          aria-label="Search stars by stage, name or hack"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          // Enter picks the first match instead of submitting the form.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (matches[0]) onChoose(matches[0].id);
          }}
        />
        <HackFilter hacks={hackOptions} value={hack} onChange={setHack} />
      </div>
      {!filtering ? (
        <span className="muted small-inline">Type part of the stage, star or hack name, e.g. “strange sands sm74”.</span>
      ) : matches.length === 0 ? (
        <span className="muted small-inline">No star on the list matches. If it isn’t on the list yet, submit it as a new star.</span>
      ) : (
        <ul className="plain picker-results">
          {matches.slice(0, PICKER_RESULTS).map((s) => (
            <li key={s.id} style={tierStyle(s.tier)}>
              <button type="button" className="picker-result" onClick={() => onChoose(s.id)}>
                <span className="tier-num">{formatTier(s.tier)}</span> {s.stage} – {s.name} <span className="muted">{formatHacks(s.hacks)}</span>
              </button>
            </li>
          ))}
          {matches.length > PICKER_RESULTS && (
            <li className="muted small-inline">
              {matches.length - PICKER_RESULTS} more match. Type more to narrow it down.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

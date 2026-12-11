import { VOTES, type StarVotesForReview } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, starTitle, tierName } from "../../format";
import { VoteText } from "../../TierVote";
import { tierStyle } from "../../tiers";

export function VotesPage() {
  return (
    <RequireRole role="mod">
      <Votes />
    </RequireRole>
  );
}

function Votes() {
  const query = useQuery({ queryKey: ["mod-votes"], queryFn: () => api.mod.votes() });
  const [all, setAll] = useState(false);
  return (
    <>
      <h1>Tier votes</h1>
      <p className="muted">
        A vote brackets a star between two of the voter’s clears and picks a tier inside. Spans count thirds (steps); a span up to {VOTES.fullSpan}{" "}
        weighs 1, a wider one √({VOTES.fullSpan}/span), and less when the pick is far below or above the voter’s level (the average of their{" "}
        {VOTES.skillClears} hardest clears). A star moves to the weighted median once the counted votes weigh {VOTES.minWeight} ({VOTES.minWeightPerClear}{" "}
        for a star with one clear), unless its tier is locked. <strong>Flagged</strong>: two strong votes (weight ≥ {VOTES.strongWeight}) whose brackets
        don’t overlap.
      </p>
      <QueryView query={query}>
        {(stars) => {
          const flagged = stars.filter((s) => s.flagged);
          const shown = all ? stars : flagged;
          return (
            <>
              <div className="tabs">
                <button className={all ? "tab" : "tab active"} onClick={() => setAll(false)}>
                  Flagged <span className="muted">{flagged.length}</span>
                </button>
                <button className={all ? "tab active" : "tab"} onClick={() => setAll(true)}>
                  All voted stars <span className="muted">{stars.length}</span>
                </button>
              </div>
              {shown.length === 0 ? (
                <p className="muted">{all ? "No votes yet." : "Nothing flagged."}</p>
              ) : (
                <ul className="plain stack">
                  {shown.map((s) => (
                    <StarVotes key={s.star.id} entry={s} />
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </QueryView>
    </>
  );
}

export function StarVotes({ entry, heading = true }: { entry: StarVotesForReview; heading?: boolean }) {
  const counted = entry.votes.filter((v) => v.counted).length;
  return (
    <li className="card stack" style={tierStyle(entry.star.tier)}>
      {heading && (
        <div className="row spread">
          <span>
            <span className="tier-num" title={tierName(entry.star.tier)}>{formatTier(entry.star.tier)}</span> <Link to={`/stars/${entry.star.slug}`}>{starTitle(entry.star)}</Link>
            {entry.flagged && <span className="badge">flagged</span>}
            {entry.star.anchor && <span className="anchor-badge">anchor</span>}
            {entry.star.tierLocked && <span className="muted small-inline"> · locked</span>}
          </span>
          <span className="muted">
            {counted} counted vote{counted === 1 ? "" : "s"} · weight {entry.weight.toFixed(2)} of {entry.needed.toFixed(1)} · consensus {tierName(entry.consensus)}
            {entry.weight < entry.needed && " (not enough to move it yet)"}
          </span>
        </div>
      )}
      <table className="list compact votes">
        <thead>
          <tr>
            <th>Voter</th>
            <th>Vote</th>
            <th className="num">Span</th>
            <th className="num">Weight</th>
          </tr>
        </thead>
        <tbody>
          {entry.votes.map((v) => (
            <tr key={v.user.id} className={v.counted ? undefined : "muted"}>
              <td>
                {v.player ? <Link to={`/players/${v.player.slug}`}>{v.player.displayName}</Link> : v.user.displayName}
                {!v.counted && <span className="small-inline"> (not counted: no clear)</span>}
              </td>
              <td>
                <VoteText vote={v} />
              </td>
              <td className="num">
                {v.span} <span className="muted">({formatTier(v.lo)} to {formatTier(v.hi)})</span>
              </td>
              <td className="num">
                {v.weight.toFixed(2)}
                {v.strong && " ●"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </li>
  );
}

import { compareStars, MIN_TIER, tierRange, type StarSummary, type TierVote, type TierVoteInput } from "@kaizo/shared";
import { useState } from "react";
import { Link } from "react-router";
import { formatTier, starTitle, tierName } from "./format";
import { tierStyle } from "./tiers";

/** One of the voter's clears, to compare with. */
export type Clear = Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier" | "clearCount" | "anchor">;
type Ref = Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;

/** A finished bracket: harder than `lower`, easier than `upper` (null is an open end). */
interface Bracket {
  lower: Ref | null;
  upper: Ref | null;
}

type Phase =
  | { kind: "idle" }
  /** Searching: the star goes somewhere between sorted[lo] and sorted[hi − 1]. */
  | { kind: "compare"; lo: number; hi: number; probe: number; history: { lo: number; hi: number; probe: number }[] }
  | { kind: "pick"; bracket: Bracket; picked: number };

/**
 * The tier vote: "harder or easier than X?" over the voter's own clears, each step halving what's
 * left (a binary search), until the star is bracketed as tightly as their clears allow. Then they pick
 * the tier that fits best inside the bracket. Calls onChange with the finished vote, or null while
 * unfinished or for "no opinion".
 */
export function TierVoteForm({
  clears,
  starId,
  currentTier,
  topTier,
  initial,
  onChange,
  required = false,
}: {
  clears: Clear[];
  /** The star being voted on, left out of the comparisons (null for a new star). */
  starId: number | null;
  /** The star's tier now, where the comparisons start (null for a new star: they start in the middle). */
  currentTier: number | null;
  topTier: number;
  /** An earlier vote to start from. */
  initial?: TierVote | null;
  onChange: (vote: TierVoteInput | null) => void;
  /** A new star must be placed, so there's no "No opinion". */
  required?: boolean;
}) {
  // One star per tier the voter has cleared, easiest tier first: stars in a tier are ties, so asking
  // about two of them can't narrow the bracket. The representative is an anchor if they've cleared
  // one there (the agreed reference for what the tier feels like), else their clear in that tier that
  // the most people have cleared, the likeliest to be familiar. The star's place in this list is what
  // the comparisons find.
  const better = (a: Clear, b: Clear) => (a.anchor !== b.anchor ? a.anchor : a.clearCount > b.clearCount);
  const sorted: Clear[] = [];
  for (const c of clears.filter((c) => c.id !== starId).sort((a, b) => compareStars(b, a))) {
    const last = sorted.at(-1);
    if (last?.tier !== c.tier) sorted.push(c);
    else if (better(c, last)) sorted[sorted.length - 1] = c;
  }
  const [phase, setPhase] = useState<Phase>(() =>
    initial ? { kind: "pick", bracket: { lower: initial.lower, upper: initial.upper }, picked: initial.pickedTier } : { kind: "idle" },
  );

  const rangeOf = (b: Bracket) => ({ lo: b.lower?.tier ?? MIN_TIER, hi: b.upper?.tier ?? topTier + 1 });
  const emit = (b: Bracket, picked: number) =>
    onChange({ lowerStarId: b.lower?.id ?? null, upperStarId: b.upper?.id ?? null, pickedTier: picked });

  const finish = (bracket: Bracket) => {
    const { lo, hi } = rangeOf(bracket);
    const picked = Math.min(hi, Math.max(lo, currentTier ?? Math.round((lo + hi) / 2)));
    setPhase({ kind: "pick", bracket, picked });
    emit(bracket, picked);
  };

  /** Where to ask next: first the clear nearest the star's tier, then the middle of what's left. */
  const probeFor = (lo: number, hi: number, first: boolean) => {
    if (!first || currentTier === null) return Math.floor((lo + hi) / 2);
    let best = Math.floor((lo + hi) / 2);
    for (let i = lo; i < hi; i++) if (Math.abs(sorted[i]!.tier - currentTier) < Math.abs(sorted[best]!.tier - currentTier)) best = i;
    return best;
  };

  const start = () => {
    onChange(null);
    if (sorted.length === 0) return finish({ lower: null, upper: null });
    setPhase({ kind: "compare", lo: 0, hi: sorted.length, probe: probeFor(0, sorted.length, true), history: [] });
  };

  const answer = (a: "harder" | "easier" | "same") => {
    if (phase.kind !== "compare") return;
    const x = sorted[phase.probe]!;
    if (a === "same") return finish({ lower: x, upper: x });
    const lo = a === "harder" ? phase.probe + 1 : phase.lo;
    const hi = a === "easier" ? phase.probe : phase.hi;
    if (lo >= hi) return finish({ lower: sorted[lo - 1] ?? null, upper: sorted[lo] ?? null });
    setPhase({ kind: "compare", lo, hi, probe: probeFor(lo, hi, false), history: [...phase.history, { lo: phase.lo, hi: phase.hi, probe: phase.probe }] });
  };

  const noOpinion = () => {
    setPhase({ kind: "idle" });
    onChange(null);
  };

  return (
    <fieldset className="tier-vote stack">
      <legend>Tier vote{!required && <span className="muted small-inline"> (optional)</span>}</legend>
      {phase.kind === "idle" && (
        <>
          <p className="muted small-inline">
            {sorted.length
              ? "Compare this star with stars you’ve cleared, a few at a time, then pick the tier that fits. Votes from players who cleared a star decide its tier."
              : "You have no clears on the list to compare with yet, so just pick the tier you think fits."}
          </p>
          <div className="row">
            <button type="button" onClick={start}>
              {sorted.length ? "Compare with my clears" : "Pick a tier"}
            </button>
            {!required && <span className="muted small-inline">No opinion until you do.</span>}
          </div>
        </>
      )}

      {phase.kind === "compare" && (
        <>
          <p className="vote-question">
            Is it harder or easier than{" "}
            <Link to={`/stars/${sorted[phase.probe]!.slug}`} target="_blank" className="vote-star" style={tierStyle(sorted[phase.probe]!.tier)}>
              <span className="tier-num">{formatTier(sorted[phase.probe]!.tier)}</span> {starTitle(sorted[phase.probe]!)}
            </Link>
            {sorted[phase.probe]!.anchor && (
              <>
                {" "}
                <span className="anchor-badge" title="Anchor: the agreed reference for what this tier feels like">
                  anchor
                </span>
              </>
            )}
            ?
          </p>
          <div className="row">
            <button type="button" className="secondary" onClick={() => answer("easier")}>
              Easier
            </button>
            <button type="button" className="secondary" onClick={() => answer("same")}>
              About the same
            </button>
            <button type="button" className="secondary" onClick={() => answer("harder")}>
              Harder
            </button>
            <span className="muted small-inline">
              {Math.ceil(Math.log2(phase.hi - phase.lo + 1))} more at most
            </span>
          </div>
          <div className="row">
            {phase.history.length > 0 && (
              <button type="button" className="secondary tiny" onClick={() => setPhase({ ...phase, ...phase.history.at(-1)!, history: phase.history.slice(0, -1) })}>
                Back
              </button>
            )}
            {!required && (
              <button type="button" className="secondary tiny" onClick={noOpinion}>
                No opinion
              </button>
            )}
          </div>
        </>
      )}

      {phase.kind === "pick" && (
        <PickTier
          bracket={phase.bracket}
          range={rangeOf(phase.bracket)}
          picked={phase.picked}
          onPick={(t) => {
            setPhase({ ...phase, picked: t });
            emit(phase.bracket, t);
          }}
          onRestart={start}
          onNoOpinion={required ? undefined : noOpinion}
        />
      )}
    </fieldset>
  );
}

function PickTier({
  bracket,
  range,
  picked,
  onPick,
  onRestart,
  onNoOpinion,
}: {
  bracket: Bracket;
  range: { lo: number; hi: number };
  picked: number;
  onPick: (tier: number) => void;
  onRestart: () => void;
  onNoOpinion?: () => void;
}) {
  const tiers = tierRange(range.lo, range.hi);
  const ref = (s: Ref) => (
    <Link to={`/stars/${s.slug}`} target="_blank">
      {starTitle(s)}
    </Link>
  );
  const same = bracket.lower && bracket.upper && bracket.lower.id === bracket.upper.id;
  return (
    <>
      <p className="small-inline">
        {same ? (
          <>About as hard as {ref(bracket.lower!)} ({tierName(bracket.lower!.tier)}).</>
        ) : bracket.lower && bracket.upper ? (
          <>
            Harder than {ref(bracket.lower)} ({tierName(bracket.lower.tier)}), easier than {ref(bracket.upper)} ({tierName(bracket.upper.tier)}).
          </>
        ) : bracket.lower ? (
          <>
            Harder than everything you’ve cleared (your hardest: {ref(bracket.lower)}, {tierName(bracket.lower.tier)}).
          </>
        ) : bracket.upper ? (
          <>
            Easier than everything you’ve cleared (your easiest: {ref(bracket.upper)}, {tierName(bracket.upper.tier)}).
          </>
        ) : (
          <>No clears to compare with.</>
        )}
      </p>
      <div className="stack">
        <span>Which tier fits best?</span>
        {tiers.length <= 18 ? (
          <div className="row tier-picks" role="radiogroup" aria-label="Tier">
            {tiers.map((t) => (
              <button
                type="button"
                key={t}
                role="radio"
                aria-checked={t === picked}
                className={t === picked ? "tier-pick picked" : "tier-pick"}
                style={tierStyle(t)}
                onClick={() => onPick(t)}
                aria-label={tierName(t)}
                title={tierName(t)}
              >
                {formatTier(t)}
              </button>
            ))}
          </div>
        ) : (
          <select aria-label="Tier" value={picked} onChange={(e) => onPick(Number(e.target.value))}>
            {tiers.map((t) => (
              <option key={t} value={t}>
                {tierName(t)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="row">
        <button type="button" className="secondary tiny" onClick={onRestart}>
          Compare again
        </button>
        {onNoOpinion && (
          <button type="button" className="secondary tiny" onClick={onNoOpinion}>
            No opinion
          </button>
        )}
      </div>
    </>
  );
}

/** A vote in one line: "Mid 6 · harder than A (6−), easier than B (6+)". */
export function VoteText({ vote }: { vote: TierVote }) {
  const ref = (s: Ref) => (
    <>
      <Link to={`/stars/${s.slug}`}>{starTitle(s)}</Link> ({formatTier(s.tier)})
    </>
  );
  const { lower, upper } = vote;
  return (
    <span className="vote-text">
      <strong>{tierName(vote.pickedTier)}</strong>
      <span className="muted">
        {" · "}
        {lower && upper && lower.id === upper.id ? (
          <>about as hard as {ref(lower)}</>
        ) : (
          <>
            {lower ? <>harder than {ref(lower)}</> : "open below"}
            {", "}
            {upper ? <>easier than {ref(upper)}</> : "open above"}
          </>
        )}
      </span>
    </span>
  );
}

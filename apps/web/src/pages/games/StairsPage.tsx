import { GAMES, stairs, stepSuggestions, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { plural, tierName } from "../../format";
import { LoginHint, MyBoard } from "../../games/MyBoard";
import { Ranking } from "../../games/Ranking";
import { StarLines } from "../../games/StarLines";
import { StarPick } from "../../games/StarPick";
import { tierStyle } from "../../tiers";

export function StairsPage() {
  const ranking = useQuery({ queryKey: ["games", "stairs"], queryFn: api.games.stairs, retry: false });
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Endless Stairs</h1>
      <p className="event-intro">
        One step for every tier, from the easiest up. Clear any star in a tier to light its step. All your clears count, in any order. A new step pays{" "}
        {GAMES.rewards.stairs.coins} coins if you submit the clear with its date.
      </p>
      <LoginHint path="/games/stairs" />
      <MyBoard>
        {(list, clears) => (
          <>
            <Climb list={list} clears={clears} />
            <Ranking
              query={ranking}
              outOf={new Set(list.map((s) => s.tier)).size}
              score={{ label: "Steps", of: (e) => e.steps }}
              detail={{ label: "In a row", of: (e) => String(e.run) }}
            />
            <p className="muted small-inline">“In a row” is how many steps are lit from the bottom up without a gap. It decides between players with as many steps.</p>
          </>
        )}
      </MyBoard>
    </>
  );
}

function Climb({ list, clears }: { list: StarSummary[]; clears: StarSummary[] }) {
  const mine = useMemo(() => stairs(clears.map((s) => s.tier), list.map((s) => s.tier)), [list, clears]);
  const cleared = useMemo(() => new Set(clears.map((s) => s.id)), [clears]);
  const { next, steps, lit, run } = mine;
  return (
    <>
      <section>
        <h2>{next === null ? "Every step is lit" : clears.length === 0 ? `Your first step: ${tierName(next)}` : `Your next step: ${tierName(next)}`}</h2>
        {next === null ? (
          <p>You’ve cleared a star in every tier on the list.</p>
        ) : (
          <>
            <p>
              {clears.length === 0
                ? "Clear any one star here to light it. Even the easiest kaizo stars take practice, so pick one you like the look of."
                : "The lowest step you haven’t lit. Any star in this tier will do, and these are good ones to start with."}
            </p>
            <div className="event-cards">
              {stepSuggestions(list, next).map((s) => (
                <div key={s.id}>
                  <StarPick star={s} cleared={false} />
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      <section>
        <h2>
          {lit.size} of {steps.length} steps
        </h2>
        <p className="muted">
          {run > 0 ? `${plural(run, "step")} in a row from the bottom. ` : ""}Pick a step to see its stars.
        </p>
        <Staircase list={list} cleared={cleared} steps={steps} lit={lit} next={next} />
      </section>
    </>
  );
}

function Staircase({ list, cleared, steps, lit, next }: { list: StarSummary[]; cleared: ReadonlySet<number>; steps: number[]; lit: ReadonlySet<number>; next: number | null }) {
  const [open, setOpen] = useState<number | null>(null);
  const box = useRef<HTMLOListElement>(null);
  const nextStep = useRef<HTMLLIElement>(null);
  // Starts at your next step, or at the top once every step is lit.
  useLayoutEffect(() => {
    if (box.current && nextStep.current) box.current.scrollTop = nextStep.current.offsetTop - (box.current.clientHeight - nextStep.current.clientHeight) / 2;
  }, []);
  const byStep = useMemo(() => {
    const by = new Map<number, StarSummary[]>();
    for (const s of list) by.set(s.tier, [...(by.get(s.tier) ?? []), s]);
    for (const stars of by.values()) stars.sort((a, b) => b.clearCount - a.clearCount);
    return by;
  }, [list]);
  return (
    <ol className="stairs" ref={box} reversed>
      {steps.map((_, i) => {
        const at = steps.length - 1 - i; // the top step comes first
        const tier = steps[at]!;
        const stars = byStep.get(tier)!;
        const done = stars.filter((s) => cleared.has(s.id)).length;
        return (
          <li key={tier} ref={tier === next ? nextStep : undefined} style={{ ...tierStyle(tier), "--up": at / Math.max(1, steps.length - 1) } as CSSProperties}>
            <button className={`step${lit.has(tier) ? " lit" : ""}${tier === next ? " next" : ""}`} aria-expanded={open === tier} onClick={() => setOpen(open === tier ? null : tier)}>
              <span className="step-tier">{tierName(tier)}</span>
              <span className="step-facts">
                {tier === next && <strong>Next · </strong>}
                {done > 0 ? `${done} of ${stars.length}` : plural(stars.length, "star")}
                {done > 0 && <span className="visually-hidden"> stars cleared</span>}
              </span>
            </button>
            {open === tier && (
              <div className="step-stars">
                <StarLines stars={stars} cleared={cleared} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

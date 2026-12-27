import { roulettePool, rouletteRange, tierLabel, tierRange, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api";
import { useAuth } from "../../auth";
import { QueryView } from "../../components";
import { formatHacks, formatTier, plural, starTitle } from "../../format";
import { HackFilter } from "../../HackFilter";
import { StarPreview } from "../../rail";
import { allHacks } from "../../starFilter";
import { tierStyle } from "../../tiers";
import { useMyPlayer } from "../../useMyClears";

/** Rows on the reel, and the one it stops on (two rows show either side of it). */
const REEL_ROWS = 36;
const STOP = REEL_ROWS - 3;
const REEL_STYLE = { "--reel-end": STOP - 2 } as CSSProperties;

/** Every item equally likely. */
function pickOne<T>(from: T[]): T {
  const limit = Math.floor(2 ** 32 / from.length) * from.length;
  const r = new Uint32Array(1);
  do crypto.getRandomValues(r);
  while (r[0]! >= limit);
  return from[r[0]! % from.length]!;
}
const fill = (pool: StarSummary[], n: number) => Array.from({ length: pool.length ? n : 0 }, () => pickOne(pool));

export function RoulettePage() {
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const { me, loading } = useAuth();
  const player = useMyPlayer();
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Star roulette</h1>
      <QueryView query={stars}>
        {(list) =>
          // The starting range depends on your clears, so wait for them.
          loading || (me?.player && player.isPending) ? (
            <p className="muted">Loading…</p>
          ) : (
            <Roulette key={me?.player?.id ?? 0} list={list} clears={player.data?.records.map((r) => r.star) ?? []} />
          )
        }
      </QueryView>
    </>
  );
}

function Roulette({ list, clears }: { list: StarSummary[]; clears: { id: number; tier: number }[] }) {
  const { me } = useAuth();
  // The settings live in the address, so a range can be shared.
  const [params, setParams] = useSearchParams();
  const top = Math.max(1, ...list.map((s) => s.tier));
  const start = useMemo(() => rouletteRange(clears.map((c) => c.tier), top), [clears, top]);
  const step = (key: string, fallback: number) => {
    const n = Number(params.get(key));
    return Math.min(top, Number.isInteger(n) && n >= 1 ? n : fallback);
  };
  const from = step("from", start.from);
  const to = Math.max(from, step("to", start.to));
  const hack = params.get("hack") ?? "";
  const oneClear = params.get("one") === "1";
  const withCleared = params.get("cleared") === "1";
  const cleared = useMemo(() => new Set(clears.map((c) => c.id)), [clears]);
  const pool = useMemo(
    () => roulettePool(list, { from, to, hack, oneClear, without: withCleared ? undefined : cleared }),
    [list, from, to, hack, oneClear, withCleared, cleared],
  );
  const hacks = useMemo(() => allHacks(list), [list]);
  const idle = useMemo(() => fill(pool, 5), [pool]);
  const [spin, setSpin] = useState<{ n: number; reel: StarSummary[]; moving: boolean } | null>(null);
  // A star from the old settings may not fit the new ones.
  useEffect(() => setSpin(null), [pool]);
  const pick = spin && !spin.moving ? spin.reel[STOP]! : null;

  const set = (changes: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  const stop = () => setSpin((s) => s && { ...s, moving: false });
  const go = () => {
    if (spin?.moving) return stop();
    const reel = fill(pool, REEL_ROWS);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setSpin((s) => ({ n: (s?.n ?? 0) + 1, reel, moving: !still }));
  };

  const tierSelect = (label: string, value: number, onPick: (t: number) => void) => (
    <label>
      {label}
      <select value={value} onChange={(e) => onPick(Number(e.target.value))}>
        {tierRange(1, top)
          .reverse()
          .map((t) => (
            <option key={t} value={t}>
              {tierLabel(t)}
            </option>
          ))}
      </select>
    </label>
  );

  return (
    <>
      <div className="roulette-options">
        {tierSelect("From", from, (t) => set({ from: String(t), to: String(Math.max(t, to)) }))}
        {tierSelect("To", to, (t) => set({ from: String(Math.min(t, from)), to: String(t) }))}
        <div className="field">
          <span>Hack</span>
          <HackFilter hacks={hacks} value={hack} onChange={(h) => set({ hack: h || null })} />
        </div>
        <div className="roulette-checks">
          {me?.player && (
            <label className="check">
              <input type="checkbox" checked={!withCleared} onChange={(e) => set({ cleared: e.target.checked ? null : "1" })} />
              Only stars I haven’t cleared
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={oneClear} onChange={(e) => set({ one: e.target.checked ? "1" : null })} />
            Only stars with one clear
          </label>
        </div>
      </div>

      {pool.length === 0 ? (
        <p>
          No star fits these settings. Try a wider tier range{hack && ", another hack"}
          {(oneClear || (me?.player && !withCleared)) && ", or untick a box"}.
        </p>
      ) : (
        <>
          <div className="row roulette-go">
            <button onClick={go}>{spin?.moving ? "Skip" : spin ? "Spin again" : "Spin"}</button>
            <span className="muted">{pool.length === 1 ? "1 star fits." : `${plural(pool.length, "star")} fit.`}</span>
          </div>
          <div className="roulette">
            <div className={`reel${pick ? " stopped" : ""}`} onClick={spin?.moving ? stop : undefined} aria-hidden>
              <ol key={spin?.n ?? 0} className={spin ? (spin.moving ? "moving" : "ended") : undefined} style={REEL_STYLE} onAnimationEnd={stop}>
                {(spin?.reel ?? idle).map((s, i) => (
                  <li key={i} style={tierStyle(s.tier)}>
                    <span className="tier-num">{formatTier(s.tier)}</span>
                    <span className="reel-name">{starTitle(s)}</span>
                    <span className="muted reel-hack">{formatHacks(s.hacks)}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="roulette-result">
              {pick ? <Result star={pick} cleared={cleared.has(pick.id)} /> : <p className="muted">{spin ? "Spinning…" : "Your star shows up here."}</p>}
            </div>
          </div>
          <p className="visually-hidden" role="status">
            {pick && `You got ${starTitle(pick)}, ${tierLabel(pick.tier)}`}
          </p>
        </>
      )}
    </>
  );
}

function Result({ star, cleared }: { star: StarSummary; cleared: boolean }) {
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

import type { PackSummary, StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { useAuth } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, plural } from "../../format";
import { heroStyle, useLoadedHeader } from "../../headers";
import { MyBoard } from "../../games/MyBoard";
import { forNewcomers, hardest, packStars, tierSpan, usePacks } from "../../games/packs";
import { tierStyle } from "../../tiers";

type Filter = "all" | "newcomers" | "nearly";
const FILTERS: Record<Filter, string> = { all: "All", newcomers: "Good for newer players", nearly: "Nearly done" };
const NONE: Record<Filter, string> = {
  all: "No packs yet.",
  newcomers: "No pack stays at tier 2 or below yet.",
  nearly: "No pack is at least half done and not finished.",
};

export function PacksPage() {
  const packs = usePacks();
  const { me } = useAuth();
  const [filter, setFilter] = useState<Filter>("all");
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <div className="row spread">
        <h1>Star packs</h1>
        {me?.player && (
          <Link className="button" to="/games/packs/new">
            Make a pack
          </Link>
        )}
      </div>
      <p className="event-intro">
        Sets of stars that players put together. Clear every star in a pack to finish it; clears you already have count. Featured packs also pay
        coins, for stars you clear after the pack was featured.
      </p>
      {me && !me.player && <p className="muted">Once you have a clear on the list, you can make packs too.</p>}
      <MyBoard>
        {(list, clears) => {
          const cleared = new Set(clears.map((s) => s.id));
          const matches = (p: PackSummary) => {
            if (filter === "all") return true;
            const stars = packStars(p.stars, list);
            if (filter === "newcomers") return forNewcomers(stars);
            const done = stars.filter((s) => cleared.has(s.id)).length;
            return done < stars.length && done * 2 >= stars.length;
          };
          return (
            <>
              {me?.player && <MyPacks list={list} cleared={cleared} />}
              <div className="tabs pack-filters" role="group" aria-label="Which packs">
                {(Object.keys(FILTERS) as Filter[])
                  .filter((f) => f !== "nearly" || cleared.size > 0)
                  .map((f) => (
                    <button key={f} className={`tab${f === filter ? " active" : ""}`} aria-pressed={f === filter} onClick={() => setFilter(f)}>
                      {FILTERS[f]}
                    </button>
                  ))}
              </div>
              <QueryView query={packs}>
                {(all) => {
                  const shown = all.filter(matches);
                  return shown.length ? <PackList packs={shown} list={list} cleared={cleared} /> : <p className="muted">{NONE[filter]}</p>;
                }}
              </QueryView>
            </>
          );
        }}
      </MyBoard>
    </>
  );
}

/** Your own drafts and hidden packs. The published ones are in the list with everyone's. */
function MyPacks({ list, cleared }: { list: StarSummary[]; cleared: ReadonlySet<number> }) {
  const mine = useQuery({ queryKey: ["games", "packs", "mine"], queryFn: api.games.myPacks, retry: false });
  const unpublished = mine.data?.filter((p) => p.status !== "published") ?? [];
  if (!unpublished.length) return null;
  return (
    <section>
      <h2>Your drafts</h2>
      <PackList packs={unpublished} list={list} cleared={cleared} />
    </section>
  );
}

function PackList({ packs, list, cleared }: { packs: PackSummary[]; list: StarSummary[]; cleared: ReadonlySet<number> }) {
  return (
    <ul className="plain pack-list">
      {packs.map((p) => (
        <PackRow key={p.id} pack={p} stars={packStars(p.stars, list)} cleared={cleared} />
      ))}
    </ul>
  );
}

function PackRow({ pack, stars, cleared }: { pack: PackSummary; stars: StarSummary[]; cleared: ReadonlySet<number> }) {
  const picture = useLoadedHeader(pack.picture);
  const top = hardest(stars);
  const done = stars.filter((s) => cleared.has(s.id)).length;
  return (
    <li className="pack-row" style={tierStyle(top?.tier ?? null)}>
      <Link to={`/games/packs/${pack.slug}`} className={`pack-picture${picture ? "" : " plain-tier"}`} style={heroStyle(picture)} tabIndex={-1} aria-hidden>
        {!picture && formatTier(top?.tier ?? null)}
      </Link>
      <div>
        <h3>
          <Link to={`/games/packs/${pack.slug}`}>{pack.title}</Link>
          {pack.featured && <span className="badge">featured</span>}
          {pack.status !== "published" && <span className="badge">{pack.status}</span>}
        </h3>
        {pack.description && <p>{pack.description}</p>}
        <p className="muted pack-facts">
          {plural(stars.length, "star")}
          {stars.length > 0 && ` · ${tierSpan(stars)}`} · by {pack.author.displayName}
          {pack.status === "published" && ` · ${pack.finished ? `${plural(pack.finished, "player")} finished it` : "nobody has finished it"}`}
        </p>
        {cleared.size > 0 && stars.length > 0 && <Progress done={done} of={stars.length} />}
      </div>
    </li>
  );
}

export function Progress({ done, of }: { done: number; of: number }) {
  return (
    <p className="pack-progress">
      <progress value={done} max={of} aria-label="Stars you’ve cleared" />
      <span>{done === of ? "Finished" : `${done} of ${of} cleared`}</span>
    </p>
  );
}

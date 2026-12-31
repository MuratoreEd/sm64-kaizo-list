import { GAMES, type PackAction, type PackDetail, type StarSummary } from "@kaizo/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../api";
import { useAuth, useIsMod } from "../../auth";
import { QueryView } from "../../components";
import { formatHacks, formatTier, plural, starTitle, tierName } from "../../format";
import { LoginHint, MyBoard } from "../../games/MyBoard";
import { packStars, tierSpan } from "../../games/packs";
import { heroStyle, useLoadedHeader } from "../../headers";
import { useEdit } from "../../mod/useEdit";
import { tierStyle } from "../../tiers";
import { Progress } from "./PacksPage";

export function PackPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["games", "pack", slug], queryFn: () => api.games.pack(slug), retry: false });
  return (
    <>
      <p className="muted">
        <Link to="/games/packs">← Star packs</Link>
      </p>
      <QueryView query={query}>{(pack) => <Pack key={pack.id} pack={pack} />}</QueryView>
    </>
  );
}

function Pack({ pack }: { pack: PackDetail }) {
  const picture = useLoadedHeader(pack.picture);
  const { me } = useAuth();
  const isMod = useIsMod();
  const { perStar, max } = GAMES.rewards.pack;
  return (
    <>
      <header className={picture ? "hero hero-star" : "star-head"} style={heroStyle(picture)}>
        <h1>{pack.title}</h1>
        <p>
          by {pack.author.slug ? <Link to={`/players/${pack.author.slug}`}>{pack.author.displayName}</Link> : pack.author.displayName}
          {pack.featured && <span className="muted"> · featured</span>}
        </p>
      </header>
      {pack.status === "hidden" && <p className="banner">A mod has hidden this pack. Only {pack.mine ? "you" : "its author"} and the mods can see it.</p>}
      {pack.status === "draft" && <p className="banner">This is a draft. Only {pack.mine ? "you" : "its author"} and the mods can see it.</p>}
      {pack.description && <p className="description">{pack.description}</p>}
      {pack.mine && pack.status !== "hidden" && <OwnerBar pack={pack} />}
      {isMod && <ModBar pack={pack} />}
      <LoginHint path={`/games/packs/${pack.slug}`} />
      <MyBoard>
        {(list, clears) => {
          const stars = packStars(pack.stars, list);
          const cleared = new Set(clears.map((s) => s.id));
          return (
            <section>
              <h2>
                {plural(stars.length, "star")}
                {stars.length > 0 && <span className="muted pack-span"> {tierSpan(stars)}</span>}
              </h2>
              {me?.player && stars.length > 0 && <Progress done={stars.filter((s) => cleared.has(s.id)).length} of={stars.length} />}
              {pack.featured && (
                <p className="muted">
                  Finishing this pack pays {perStar} coins for each star you clear from now on, up to {max}. Add the date when you submit a clear, or it
                  can’t count.
                </p>
              )}
              <PackStars stars={stars} notes={pack.notes} cleared={cleared} />
            </section>
          );
        }}
      </MyBoard>
      {pack.status === "published" && (
        <section>
          <h2>Finished by</h2>
          {pack.finishers.length ? (
            <p className="pack-finishers">
              {pack.finishers.map((p, i) => (
                <span key={p.slug}>
                  {i > 0 && ", "}
                  <Link to={`/players/${p.slug}`}>{p.displayName}</Link>
                </span>
              ))}
            </p>
          ) : (
            <p className="muted">Nobody yet.</p>
          )}
        </section>
      )}
      {me && !pack.mine && pack.status === "published" && <Report id={pack.id} />}
    </>
  );
}

function PackStars({ stars, notes, cleared }: { stars: StarSummary[]; notes: Record<number, string>; cleared: ReadonlySet<number> }) {
  return (
    <ul className="plain star-lines">
      {stars.map((s) => (
        <li key={s.id} style={tierStyle(s.tier)}>
          <span className="tier-num" title={tierName(s.tier)}>
            {formatTier(s.tier)}
          </span>
          <span className="star-line-name">
            <Link to={`/stars/${s.slug}`}>{starTitle(s)}</Link> <span className="muted">{formatHacks(s.hacks)}</span>
            {notes[s.id] && <span className="pack-note">{notes[s.id]}</span>}
          </span>
          <span className="star-line-facts muted">{cleared.has(s.id) ? <strong>Cleared</strong> : plural(s.clearCount, "clear")}</span>
        </li>
      ))}
    </ul>
  );
}

function OwnerBar({ pack }: { pack: PackDetail }) {
  const navigate = useNavigate();
  const publish = useEdit(() => api.games.publishPack(pack.id));
  const remove = useMutation({ mutationFn: () => api.games.deletePack(pack.id) });
  const refresh = useEdit(async () => {});
  const tooFew = pack.stars.length < GAMES.packs.minStars;
  const error = publish.error ?? remove.error;
  return (
    <div className="stack pack-owner">
      <div className="row">
        {pack.status === "draft" && (
          <button disabled={tooFew || publish.isPending} onClick={() => publish.mutate(undefined)}>
            Publish
          </button>
        )}
        <Link className="button secondary" to={`/games/packs/${pack.slug}/edit`}>
          Edit
        </Link>
        {!pack.featured && (
          <button
            className="secondary"
            disabled={remove.isPending}
            onClick={() =>
              confirm("Delete this pack? This can’t be undone.") &&
              remove.mutate(undefined, {
                onSuccess: async () => {
                  await navigate("/games/packs");
                  refresh.mutate(undefined);
                },
              })
            }
          >
            Delete
          </button>
        )}
      </div>
      {pack.status === "draft" && tooFew && <p className="muted">Add at least {GAMES.packs.minStars} stars to publish it.</p>}
      {error && <p className="error">{error.message}</p>}
    </div>
  );
}

function ModBar({ pack }: { pack: PackDetail }) {
  const act = useEdit((action: PackAction) => api.mod.packAction(pack.id, action));
  const button = (action: PackAction, label: string) => (
    <button className="secondary" disabled={act.isPending} onClick={() => act.mutate(action)}>
      {label}
    </button>
  );
  return (
    <div className="row mod-bar">
      <span className="badge">mod</span>
      {pack.status === "published" && (pack.featured ? button("unfeature", "Stop featuring") : button("feature", "Feature"))}
      {pack.status === "published" && button("hide", "Hide")}
      {pack.status === "hidden" && button("unhide", "Unhide")}
      {!pack.mine && (
        <Link className="button secondary" to={`/games/packs/${pack.slug}/edit`}>
          Edit
        </Link>
      )}
      {act.isError && <span className="error">{act.error.message}</span>}
    </div>
  );
}

function Report({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const send = useMutation({ mutationFn: () => api.games.reportPack(id, reason) });
  if (send.isSuccess) return <p className="muted">Thanks, the mods will look at it.</p>;
  if (!open)
    return (
      <p>
        <button className="link-button" onClick={() => setOpen(true)}>
          Report this pack
        </button>
      </p>
    );
  return (
    <form
      className="stack edit-form narrow"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <label>
        What’s wrong with it?
        <input value={reason} maxLength={300} required autoFocus onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="row">
        <button disabled={send.isPending || !reason.trim()}>Send to the mods</button>
        <button type="button" className="secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {send.isError && <p className="error">{send.error.message}</p>}
    </form>
  );
}

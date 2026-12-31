import { formatPoints, type StarDetail, type TierVoteInput } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { PlayerLink } from "../games/PlayerLink";
import { api } from "../api";
import { rememberReturnPath, useAuth, useIsMod } from "../auth";
import { QueryView } from "../components";
import { formatRating, starTitle, tierName } from "../format";
import { CompletionsEditor } from "../mod/CompletionsEditor";
import { HistoryList } from "../mod/HistoryList";
import { StarEditForm } from "../mod/StarEditForm";
import { useEdit } from "../mod/useEdit";
import { useFeature } from "../features";
import { useBounty } from "../games/bounties";
import { heroStyle } from "../headers";
import { StarVotes } from "./mod/VotesPage";
import { TierVoteForm } from "../TierVote";
import { useSettings } from "../settings";
import { tierStyle } from "../tiers";

export function StarPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["star", slug], queryFn: () => api.star(slug) });
  return <QueryView query={query}>{(star) => <Star star={star} />}</QueryView>;
}

function Star({ star }: { star: StarDetail }) {
  // Absent only while the site is newer than the API, during a deploy.
  const downloads = star.downloads ?? [];
  const isMod = useIsMod();
  const { me } = useAuth();
  const bounty = useBounty(star.id);
  // A First Steps star that isn't on the list: it has no tier, points or votes, but takes clears.
  const starter = useFeature("games") && star.archived && star.starter;
  const myClear = me?.player && star.records.some((r) => r.player.id === me.player!.id);
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showVotes, setShowVotes] = useState(false);
  const { legacyColumn } = useSettings();
  const update = useEdit(api.mod.updateStar.bind(null, star.id), () => setEditing(false));
  const flags = useEdit((patch: { tierLocked?: boolean; isAnchor?: boolean }) => api.mod.updateStar(star.id, patch));
  const archive = useEdit(() => (star.archived ? api.mod.restoreStar(star.id) : api.mod.archiveStar(star.id)));

  return (
    <>
      <p className="muted">
        {starter ? (
          <Link to="/games/first-steps">← First Steps</Link>
        ) : (
          <Link to={star.archived ? "/" : `/?tier=${star.tier}`}>← {star.archived ? "The list" : tierName(star.tier)}</Link>
        )}
      </p>
      {star.archived && !starter && <p className="banner">This star has been removed from the list.</p>}

      {editing ? (
        <StarEditForm
          initial={{
            stage: star.stage,
            name: star.name,
            tier: star.tier,
            hacks: star.hacks.map((h) => h.abbreviation),
            description: star.description,
            videoUrl: star.videoUrl,
          }}
          submitLabel="Save"
          pending={update.isPending}
          error={update.error}
          onSubmit={(input) => update.mutate(input)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <header className={star.headerImage ? "hero hero-star" : "star-head"} style={heroStyle(star.headerImage)}>
            <h1>{starTitle(star)}</h1>
            <p className="star-facts" style={tierStyle(star.tier)}>
              {star.hacks.map((h) => h.name ?? h.abbreviation).join(" / ")}{" "}
              {starter ? <span className="starter-tag">First Steps star</span> : <span className="tier-chip">{tierName(star.tier)}</span>}
              {star.anchor && (
                <span className="anchor-badge" title="A well-known star that shows what this tier feels like">
                  anchor
                </span>
              )}
              {bounty && (
                <Link className="bounty-tag" to="/games/bounties" title="The first player to clear this star now gets the coins">
                  {bounty.pot}-coin bounty
                </Link>
              )}
              {star.points !== null && <span className="muted"> · {formatPoints(star.points)} points</span>}
              {legacyColumn && star.legacyTier !== null && <span className="muted"> · legacy rating {formatRating(star.legacyTier)}</span>}
            </p>
            <p className="muted small-inline">
              {starter
                ? "A good star to start kaizo with. It’s too easy for the list, so it gives no points."
                : star.votes.count === 0
                ? "No tier votes yet."
                : `${star.votes.count} tier vote${star.votes.count === 1 ? "" : "s"} · consensus ${tierName(star.votes.consensus)}`}
              {starter
                ? ""
                : star.tierLocked
                ? " · tier locked by the mods"
                : star.votes.count > 0 && star.votes.weight < star.votes.needed
                  ? ` · votes weigh ${star.votes.weight.toFixed(2)} of the ${star.votes.needed.toFixed(1)} needed to move it`
                  : ""}
            </p>
          </header>
          {(star.videoUrl || downloads.length > 0) && (
            <p className="row">
              {star.videoUrl && <a href={star.videoUrl}>Showcase video</a>}
              {downloads.map((d) => (
                <a key={d.url} href={d.url}>
                  Download {d.name}
                </a>
              ))}
            </p>
          )}
          {starter && star.howTo && (
            <p className="description">
              <strong>How to get there:</strong> {star.howTo}
            </p>
          )}
          {star.description && <p className="description">{star.description}</p>}
        </>
      )}

      {isMod && !editing && (
        <div className="row mod-bar">
          <span className="badge">mod</span>
          <button className="secondary" onClick={() => setEditing(true)}>
            Edit star
          </button>
          <button
            className="secondary"
            disabled={archive.isPending}
            onClick={() =>
              (star.archived || confirm("Remove this star from the list? Its clears are kept and you can restore it later.")) &&
              archive.mutate(undefined)
            }
          >
            {star.archived ? "Restore to the list" : "Archive (remove from list)"}
          </button>
          <button
            className="secondary"
            disabled={flags.isPending}
            title="A locked tier isn't moved by votes"
            onClick={() => flags.mutate({ tierLocked: !star.tierLocked })}
          >
            {star.tierLocked ? "Unlock tier" : "Lock tier"}
          </button>
          <button
            className="secondary"
            disabled={flags.isPending}
            title="Anchors show voters what a tier feels like. Marking one also locks its tier."
            onClick={() => flags.mutate({ isAnchor: !star.anchor })}
          >
            {star.anchor ? "Unmark anchor" : "Mark as anchor"}
          </button>
          <button className="secondary" onClick={() => setShowVotes((v) => !v)}>
            {showVotes ? "Hide votes" : "Votes"}
          </button>
          <Link
            className="button secondary"
            to={`/mod/levels?show=all&q=${encodeURIComponent(star.stage)}`}
          >
            Level header
          </Link>
          <button className="secondary" onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? "Hide history" : "History"}
          </button>
          {archive.isError && <span className="error">{archive.error.message}</span>}
          {flags.isError && <span className="error">{flags.error.message}</span>}
        </div>
      )}
      {isMod && showVotes && <ModVotes starId={star.id} />}
      {!star.archived && myClear && <VotePanel star={star} />}
      {isMod && showHistory && (
        <section className="card">
          <h2>History</h2>
          <HistoryList filter={{ star: String(star.id) }} />
        </section>
      )}

      <div className="row spread">
        <h2>Completions ({star.records.length})</h2>
        {(!star.archived || starter) &&
          (me ? (
            !myClear && (
              <Link className="button" to={`/submit?star=${star.slug}`}>
                Submit your clear
              </Link>
            )
          ) : (
            <Link to="/login" onClick={() => rememberReturnPath(`/stars/${star.slug}`)}>
              Log in to submit a clear
            </Link>
          ))}
      </div>
      {isMod ? (
        <CompletionsEditor star={star} />
      ) : star.records.length === 0 ? (
        <p className="muted">Nobody has cleared this yet.</p>
      ) : (
        <ol className="records">
          {star.records.map((r) => (
            <li key={r.id}>
              <PlayerLink player={r.player} />
              {r.videoUrl && (
                <>
                  {" "}
                  · <a href={r.videoUrl}>video</a>
                </>
              )}
              {r.achievedAt && <span className="muted"> · {r.achievedAt}</span>}
            </li>
          ))}
        </ol>
      )}
      {star.sourceUrl && (
        <p className="muted small">
          Imported from <a href={star.sourceUrl}>the Kaizo 64 Archive</a>.
        </p>
      )}
    </>
  );
}

/** Mods: every vote on this star, with its weight. */
function ModVotes({ starId }: { starId: number }) {
  const query = useQuery({ queryKey: ["mod-votes", starId], queryFn: () => api.mod.votes(starId) });
  return (
    <section className="card">
      <h2>Tier votes</h2>
      <QueryView query={query}>
        {(list) => (list.length === 0 ? <p className="muted">No votes on this star.</p> : <StarVotes entry={list[0]!} heading={false} />)}
      </QueryView>
    </section>
  );
}

/** Your tier vote on a star you've cleared: compare it with your other clears and pick a tier. */
function VotePanel({ star }: { star: StarDetail }) {
  const { me } = useAuth();
  const mySlug = me!.player!.slug;
  const mine = useQuery({ queryKey: ["player", mySlug], queryFn: () => api.player(mySlug) });
  const current = useQuery({ queryKey: ["my-vote", star.id], queryFn: () => api.myVote(star.id) });
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const [draft, setDraft] = useState<TierVoteInput | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useEdit(() => api.setMyVote(star.id, draft!), () => setSaved(true));
  const remove = useEdit(() => api.clearMyVote(star.id), () => setSaved(true));
  if (!mine.data || current.isPending || !list.data) return null;
  return (
    <section className="card stack vote-panel">
      <h2>Your tier vote</h2>
      <TierVoteForm
        key={current.data?.updatedAt ?? "none"}
        clears={mine.data.records.map((r) => r.star)}
        starId={star.id}
        currentTier={star.tier}
        topTier={list.data[0]?.tier ?? star.tier}
        initial={current.data}
        onChange={(v) => {
          setDraft(v);
          setSaved(false);
        }}
      />
      <div className="row">
        <button disabled={!draft || save.isPending} onClick={() => save.mutate(undefined)}>
          {current.data ? "Update vote" : "Save vote"}
        </button>
        {current.data && (
          <button className="secondary" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>
            Remove my vote
          </button>
        )}
        {saved && !save.isPending && !remove.isPending && <span className="muted">Saved.</span>}
        {(save.error ?? remove.error) && <span className="error">{(save.error ?? remove.error)!.message}</span>}
      </div>
    </section>
  );
}

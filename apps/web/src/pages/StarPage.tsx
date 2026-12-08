import { formatPoints, LIST_SECTIONS, sectionFor, type StarDetail } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { rememberReturnPath, useAuth, useIsMod } from "../auth";
import { QueryView } from "../components";
import { formatTier, starTitle } from "../format";
import { CompletionsEditor } from "../mod/CompletionsEditor";
import { HistoryList } from "../mod/HistoryList";
import { StarEditForm } from "../mod/StarEditForm";
import { useEdit } from "../mod/useEdit";
import { HeaderImageEditor } from "../mod/HeaderImageEditor";
import { heroStyle } from "../headers";

export function StarPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["star", slug], queryFn: () => api.star(slug) });
  return <QueryView query={query}>{(star) => <Star star={star} />}</QueryView>;
}

function Star({ star }: { star: StarDetail }) {
  const isMod = useIsMod();
  const { me } = useAuth();
  const myClear = me?.player && star.records.some((r) => r.player.id === me.player!.id);
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const setHeader = useEdit(api.mod.setStarHeader.bind(null, star.id), () => setEditingHeader(false));
  const update = useEdit(api.mod.updateStar.bind(null, star.id), () => setEditing(false));
  const archive = useEdit(() => (star.archived ? api.mod.restoreStar(star.id) : api.mod.archiveStar(star.id)));

  return (
    <>
      <p className="muted">
        {(() => {
          const section = star.archived ? LIST_SECTIONS[0] : sectionFor(star.position);
          return <Link to={section.key === "main" ? "/" : `/?list=${section.key}`}>← {section.label}</Link>;
        })()}
        {!star.archived && <> · #{star.position}</>}
      </p>
      {star.archived && <p className="banner">This star has been removed from the list.</p>}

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
            <p>
              {star.hacks.map((h) => h.name ?? h.abbreviation).join(" / ")}
              <span className="muted"> · Tier {formatTier(star.tier)}</span>
              {star.points !== null && <span className="muted"> · {formatPoints(star.points)} points</span>}
            </p>
          </header>
          {star.videoUrl && (
            <p>
              <a href={star.videoUrl}>Showcase video</a>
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
          <button className="secondary" onClick={() => setEditingHeader((v) => !v)}>
            Header image
          </button>
          <button className="secondary" onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? "Hide history" : "History"}
          </button>
          {archive.isError && <span className="error">{archive.error.message}</span>}
        </div>
      )}
      {isMod && editingHeader && (
        <section className="card">
          <h2>Level header image</h2>
          <p className="muted small-inline">
            Shared by every star in {star.stage}
            {star.hacks.length > 0 && <> ({star.hacks.map((h) => h.abbreviation).join(" / ")})</>}
            {star.levelStarCount > 1 ? `: ${star.levelStarCount} stars on the list` : ""}. Shown at the top of their star pages and on
            their preview cards.
          </p>
          <HeaderImageEditor
            current={star.headerImage}
            pending={setHeader.isPending}
            error={setHeader.error}
            onSave={(input) => setHeader.mutate(input)}
            onCancel={() => setEditingHeader(false)}
          />
        </section>
      )}
      {isMod && showHistory && (
        <section className="card">
          <h2>History</h2>
          <HistoryList filter={{ star: String(star.id) }} />
        </section>
      )}

      <div className="row spread">
        <h2>Completions ({star.records.length})</h2>
        {!star.archived &&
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
              <Link to={`/players/${r.player.slug}`}>{r.player.displayName}</Link>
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

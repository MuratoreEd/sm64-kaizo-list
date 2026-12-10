import { hasRole, type PlayerSummary, type StarDetail } from "@kaizo/shared";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { PlayerPicker } from "../components";
import { useEdit } from "./useEdit";

type Rec = StarDetail["records"][number];

/** Mod view of a star's clears: add, edit, remove and reorder. */
export function CompletionsEditor({ star }: { star: StarDetail }) {
  const ids = star.records.map((r) => r.id);
  const reorder = useEdit((order: number[]) => api.mod.reorderRecords(star.id, order));
  const move = (i: number, by: number) => {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    reorder.mutate(next);
  };

  return (
    <>
      {reorder.isError && <p className="error">{reorder.error.message}</p>}
      {star.records.length === 0 && <p className="muted">Nobody has cleared this yet.</p>}
      <ol className="records editing">
        {star.records.map((r, i) => (
          <RecordRow
            key={r.id}
            record={r}
            onUp={i > 0 ? () => move(i, -1) : undefined}
            onDown={i < ids.length - 1 ? () => move(i, 1) : undefined}
            busy={reorder.isPending}
          />
        ))}
      </ol>
      <AddRecord starId={star.id} />
    </>
  );
}

function RecordRow({ record, onUp, onDown, busy }: { record: Rec; onUp?: () => void; onDown?: () => void; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  const [videoUrl, setVideoUrl] = useState(record.videoUrl ?? "");
  const [achievedAt, setAchievedAt] = useState(record.achievedAt ?? "");
  const save = useEdit(
    () => api.mod.updateRecord(record.id, { videoUrl: videoUrl.trim() || null, achievedAt: achievedAt || null }),
    () => setEditing(false),
  );
  const remove = useEdit(() => api.mod.deleteRecord(record.id));

  return (
    <li>
      <div className="row">
        <span className="move-buttons">
          <button className="secondary tiny" disabled={!onUp || busy} onClick={onUp} aria-label="Move up">
            ▲
          </button>
          <button className="secondary tiny" disabled={!onDown || busy} onClick={onDown} aria-label="Move down">
            ▼
          </button>
        </span>
        <Link to={`/players/${record.player.slug}`}>{record.player.displayName}</Link>
        {record.player.banned && (
          <span className="badge" title="Hidden from everyone but mods">
            banned
          </span>
        )}
        {!editing && (
          <>
            {record.videoUrl ? <a href={record.videoUrl}>video</a> : <span className="muted">no video</span>}
            {record.achievedAt && <span className="muted">{record.achievedAt}</span>}
            <button className="link-button" onClick={() => setEditing(true)}>
              edit
            </button>
            <button
              className="link-button"
              disabled={remove.isPending}
              onClick={() => confirm(`Remove ${record.player.displayName}'s clear? (You can revert this from History.)`) && remove.mutate(undefined)}
            >
              remove
            </button>
          </>
        )}
      </div>
      {editing && (
        <form
          className="row inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(undefined);
          }}
        >
          <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="Video link" />
          <input type="date" value={achievedAt} onChange={(e) => setAchievedAt(e.target.value)} title="Date (optional)" />
          <button type="submit" disabled={save.isPending}>
            Save
          </button>
          <button type="button" className="secondary" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
      {(save.isError || remove.isError) && <p className="error">{(save.error ?? remove.error)?.message}</p>}
    </li>
  );
}

function AddRecord({ starId }: { starId: number }) {
  const { me } = useAuth();
  const [player, setPlayer] = useState<PlayerSummary | null>(null);
  // Mods submit their own clears like everyone else; only admins may add them here.
  const ownClear = !!player && player.id === me?.player?.id && !hasRole(me.role, "admin");
  const [newName, setNewName] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [achievedAt, setAchievedAt] = useState("");
  const reset = () => {
    setPlayer(null);
    setNewName(null);
    setVideoUrl("");
    setAchievedAt("");
  };
  const add = useEdit(
    () =>
      api.mod.addRecord(starId, {
        ...(player ? { playerId: player.id } : { newPlayerName: newName?.trim() }),
        videoUrl: videoUrl.trim() || undefined,
        achievedAt: achievedAt || undefined,
      }),
    reset,
  );

  return (
    <div className="card stack">
      <strong>Add a clear</strong>
      {player ? (
        <p>
          Player: <strong>{player.displayName}</strong>{" "}
          <button type="button" className="link-button" onClick={() => setPlayer(null)}>
            (change)
          </button>
        </p>
      ) : newName !== null ? (
        <div className="row">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New player's name" maxLength={60} autoFocus />
          <button type="button" className="link-button" onClick={() => setNewName(null)}>
            pick an existing player instead
          </button>
        </div>
      ) : (
        <div className="row">
          <PlayerPicker onPick={setPlayer} placeholder="Search for the player…" />
          <button type="button" className="link-button" onClick={() => setNewName("")}>
            or add a new player
          </button>
        </div>
      )}
      <div className="row">
        <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="Video link" />
        <input type="date" value={achievedAt} onChange={(e) => setAchievedAt(e.target.value)} title="Date (optional)" />
        <button disabled={add.isPending || ownClear || !(player || newName?.trim())} onClick={() => add.mutate(undefined)}>
          Add clear
        </button>
      </div>
      {ownClear && (
        <p className="muted small-inline">
          That’s you. Submit your own clears from the <Link to="/submit">Submit page</Link> and another mod will approve them.
        </p>
      )}
      {add.isError && <p className="error">{add.error.message}</p>}
    </div>
  );
}

import type { PlayerDetail, PlayerSummary } from "@kaizo/shared";
import { useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../api";
import { PlayerPicker } from "../components";
import { useEdit } from "./useEdit";

/** Mod controls on a player page: name, country, old names, merge. */
export function PlayerEditPanel({ player }: { player: PlayerDetail }) {
  const navigate = useNavigate();
  const [name, setName] = useState(player.displayName);
  const [country, setCountry] = useState(player.country ?? "");
  const [alias, setAlias] = useState("");
  const [mergeTarget, setMergeTarget] = useState<PlayerSummary | null>(null);
  const [banning, setBanning] = useState(false);
  const [banReason, setBanReason] = useState("");

  const save = useEdit(() => api.mod.updatePlayer(player.id, { displayName: name.trim(), country: country.trim() || null }));
  const addAlias = useEdit(() => api.mod.addAlias(player.id, alias.trim()), () => setAlias(""));
  const removeAlias = useEdit((a: string) => api.mod.removeAlias(player.id, a));
  const merge = useEdit(
    () => api.mod.mergePlayer(player.id, mergeTarget!.id),
    (r) => navigate(`/players/${r.slug}`, { replace: true }),
  );
  const ban = useEdit(() => api.mod.banPlayer(player.id, banReason.trim() || null), () => setBanning(false));
  const unban = useEdit(() => api.mod.unbanPlayer(player.id));
  const error = save.error ?? addAlias.error ?? removeAlias.error ?? merge.error ?? ban.error ?? unban.error;

  return (
    <section className="card stack">
      <h2>Edit player</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined);
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required aria-label="Display name" />
        <input value={country} onChange={(e) => setCountry(e.target.value)} maxLength={40} placeholder="Country" aria-label="Country" />
        <button type="submit" disabled={save.isPending || (name.trim() === player.displayName && (country.trim() || null) === player.country)}>
          Save
        </button>
      </form>

      <div>
        <strong>Old names</strong> <span className="muted small-inline">(used when searching and matching)</span>
        <div className="row">
          {player.aliases.map((a) => (
            <span key={a} className="chip">
              {a}
              <button className="link-button" aria-label={`Remove ${a}`} disabled={removeAlias.isPending} onClick={() => removeAlias.mutate(a)}>
                ×
              </button>
            </span>
          ))}
          {player.aliases.length === 0 && <span className="muted">None</span>}
        </div>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            addAlias.mutate(undefined);
          }}
        >
          <input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={60} placeholder="Add an old name" />
          <button type="submit" className="secondary" disabled={!alias.trim() || addAlias.isPending}>
            Add
          </button>
        </form>
      </div>

      <div>
        <strong>Merge into another player</strong>
        <p className="muted small-inline">
          For duplicates. Moves this player’s clears and old names to the other player, then deletes this one. Can’t be reverted.
        </p>
        {mergeTarget ? (
          <div className="row">
            <span>
              Merge <strong>{player.displayName}</strong> into <strong>{mergeTarget.displayName}</strong>?
            </span>
            <button
              className="danger"
              disabled={merge.isPending}
              onClick={() => confirm(`Merge ${player.displayName} into ${mergeTarget.displayName}? This can't be undone.`) && merge.mutate(undefined)}
            >
              Merge
            </button>
            <button className="secondary" onClick={() => setMergeTarget(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <PlayerPicker onPick={(p) => p.id !== player.id && setMergeTarget(p)} placeholder="Search for the player to keep…" />
        )}
      </div>
      <div>
        <strong>{player.ban ? "Banned" : "Ban from the list"}</strong>
        {player.ban ? (
          <div className="row">
            <span className="muted small-inline">Their clears are hidden from star pages, leaderboards and activity, and they can’t submit.</span>
            <button className="secondary" disabled={unban.isPending} onClick={() => unban.mutate(undefined)}>
              Unban
            </button>
          </div>
        ) : (
          <>
            <p className="muted small-inline">
              Hides their clears from star pages, leaderboards and activity, hides this page from everyone but mods, and stops their
              account submitting. Nothing is deleted: unbanning brings it all back.
            </p>
            {banning ? (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  ban.mutate(undefined);
                }}
              >
                <input value={banReason} onChange={(e) => setBanReason(e.target.value)} maxLength={500} placeholder="Reason (for mods)" autoFocus />
                <button type="submit" className="danger" disabled={ban.isPending}>
                  Ban {player.displayName}
                </button>
                <button type="button" className="secondary" onClick={() => setBanning(false)}>
                  Cancel
                </button>
              </form>
            ) : (
              <button className="secondary" onClick={() => setBanning(true)}>
                Ban…
              </button>
            )}
          </>
        )}
      </div>
      {error && <p className="error">{error.message}</p>}
    </section>
  );
}

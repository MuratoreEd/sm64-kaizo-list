import { LIST_SECTIONS } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../api";
import { RequireRole, useAuth } from "../auth";
import { QueryView } from "../components";
import { formatTier } from "../format";
import { useEdit } from "../mod/useEdit";

export function SubmitPage() {
  return (
    <RequireRole role="user">
      <Submit />
    </RequireRole>
  );
}

function Submit() {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const stars = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const [starId, setStarId] = useState<number | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [achievedAt, setAchievedAt] = useState("");
  const [note, setNote] = useState("");
  const [newPlayerName, setNewPlayerName] = useState(me!.displayName);
  const [sent, setSent] = useState<string | null>(null);

  const preselected = stars.data?.find((s) => s.slug === params.get("star"))?.id ?? null;
  const chosen = starId ?? preselected;
  const submit = useEdit(
    () =>
      api.submit({
        starId: chosen!,
        videoUrl: videoUrl.trim(),
        achievedAt: achievedAt || null,
        note: note.trim() || null,
        newPlayerName: me!.player ? null : newPlayerName.trim(),
      }),
    () => {
      const star = stars.data?.find((s) => s.id === chosen);
      setSent(star ? `${star.stage} – ${star.name}` : "your clear");
      setVideoUrl("");
      setAchievedAt("");
      setNote("");
      setStarId(null);
    },
  );

  if (me!.pendingClaim)
    return (
      <div className="narrow">
        <h1>Submit a clear</h1>
        <p>
          Your request to be linked to <strong>{me!.pendingClaim.player.displayName}</strong> is still waiting for a mod. Once it’s
          approved you can submit clears here.
        </p>
      </div>
    );

  return (
    <div className="narrow">
      <h1>Submit a clear</h1>
      {sent && (
        <p className="flash">
          Submitted {sent}. A mod will check the video; you can follow it on <Link to="/account">your account page</Link>.
        </p>
      )}
      <p className="muted">
        Submitting as{" "}
        {me!.player ? (
          <Link to={`/players/${me!.player.slug}`}>{me!.player.displayName}</Link>
        ) : (
          <>a new player (see below)</>
        )}
        . A mod watches the video before it goes on the list.
      </p>
      <QueryView query={stars}>
        {(list) => (
          <form
            className="card stack edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit.mutate(undefined);
            }}
          >
            <label>
              Star
              <select value={chosen ?? ""} onChange={(e) => setStarId(Number(e.target.value) || null)} required>
                <option value="">Pick a star…</option>
                {LIST_SECTIONS.map((section) => (
                  <optgroup key={section.key} label={section.label}>
                    {list
                      .filter((s) => s.position >= section.from && s.position <= section.to)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          #{s.position} {s.stage} – {s.name} ({formatTier(s.tier)})
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>
              Video link
              <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} required placeholder="https://youtu.be/…" />
              <span className="muted small-inline">The full clear, start to finish. YouTube, Twitch, Bilibili, etc.</span>
            </label>
            <label>
              <span>
                Date cleared <span className="muted small-inline">(optional)</span>
              </span>
              <input type="date" value={achievedAt} onChange={(e) => setAchievedAt(e.target.value)} />
            </label>
            {!me!.player && (
              <label>
                Your player name on the list
                <input value={newPlayerName} onChange={(e) => setNewPlayerName(e.target.value)} required maxLength={60} />
                <span className="muted small-inline">
                  You’re not on the list yet, so a mod will add you with this name. Already on it under some name? Claim it from{" "}
                  <Link to="/account">your account page</Link> first.
                </span>
              </label>
            )}
            <label>
              <span>
                Note for the mods <span className="muted small-inline">(optional)</span>
              </span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} />
            </label>
            {submit.isError && <p className="error">{submit.error.message}</p>}
            <div>
              <button type="submit" disabled={submit.isPending || !chosen}>
                Submit
              </button>
            </div>
          </form>
        )}
      </QueryView>
    </div>
  );
}

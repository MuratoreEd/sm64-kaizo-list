import type { StarInput } from "@kaizo/shared";
import { useState } from "react";
import { HackPicker } from "./HackPicker";

const EMPTY: StarInput = { stage: "", name: "", tier: null, hacks: [], description: null, videoUrl: null };

/** Create/edit form for a star's fields. Position isn't editable: it follows the tier. */
export function StarEditForm({
  initial = EMPTY,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: StarInput;
  submitLabel: string;
  pending: boolean;
  error: Error | null;
  onSubmit: (input: StarInput) => void;
  onCancel: () => void;
}) {
  const [stage, setStage] = useState(initial.stage);
  const [name, setName] = useState(initial.name);
  const [tier, setTier] = useState(initial.tier === null ? "" : String(initial.tier));
  const [hacks, setHacks] = useState(initial.hacks);
  const [videoUrl, setVideoUrl] = useState(initial.videoUrl ?? "");
  const [description, setDescription] = useState(initial.description ?? "");

  return (
    <form
      className="card stack edit-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          stage: stage.trim(),
          name: name.trim(),
          tier: tier.trim() === "" ? null : Number(tier),
          hacks,
          videoUrl: videoUrl.trim() || null,
          description: description.trim() || null,
        });
      }}
    >
      <label>
        Stage
        <input value={stage} onChange={(e) => setStage(e.target.value)} required maxLength={100} placeholder="e.g. Bob-omb Battlefield" />
      </label>
      <label>
        Star name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={150} />
      </label>
      <label>
        Tier
        <input type="number" step="0.01" min={0} max={20} value={tier} onChange={(e) => setTier(e.target.value)} placeholder="e.g. 8.95" />
        <span className="muted small-inline">The list position follows the tier automatically.</span>
      </label>
      <div>
        Hack(s)
        <HackPicker value={hacks} onChange={setHacks} />
      </div>
      <label>
        Showcase video
        <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://…" />
      </label>
      <label>
        Description
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={5000} />
      </label>
      {error && <p className="error">{error.message}</p>}
      <div className="row">
        <button type="submit" disabled={pending}>
          {submitLabel}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

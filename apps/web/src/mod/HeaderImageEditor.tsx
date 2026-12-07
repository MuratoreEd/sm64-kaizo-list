import type { HeaderImage, HeaderImageInput } from "@kaizo/shared";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { api } from "../api";
import { heroStyle } from "../headers";
import { prepareImage } from "./prepareImage";

type Draft = { imageId: number; url: string; focusX: number; focusY: number };

/** How the picture gets cropped where it's shown: headers are wide strips; backgrounds fill the screen. */
const SHAPES = {
  header: [
    { label: "Wide screen", className: "wide" },
    { label: "Phone", className: "phone" },
  ],
  screen: [
    { label: "Wide screen", className: "screen" },
    { label: "Phone", className: "tall" },
  ],
};

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

/**
 * Upload a header image and choose its focal point: the spot that stays in view however the
 * header is cropped. Live previews show the crop on a wide screen and on a phone.
 */
export function HeaderImageEditor({
  current,
  onSave,
  onCancel,
  pending,
  error,
  shape = "header",
  canRemove = true,
  extraChanged = false,
  saveLabel = "Save header",
  children,
}: {
  saveLabel?: string;
  current: HeaderImage | null;
  shape?: keyof typeof SHAPES;
  /** Show "Remove image" (saves imageId null). */
  canRemove?: boolean;
  /** Fields the parent adds as children (e.g. a caption) have changed, so Save is allowed. */
  extraChanged?: boolean;
  children?: ReactNode;
  onSave: (input: HeaderImageInput) => void;
  onCancel: () => void;
  pending: boolean;
  error: Error | null;
}) {
  const [draft, setDraft] = useState<Draft | null>(current);
  const [status, setStatus] = useState<"idle" | "preparing" | "uploading">("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    try {
      setStatus("preparing");
      const blob = await prepareImage(file);
      setStatus("uploading");
      const uploaded = await api.mod.uploadImage(blob);
      setDraft({ imageId: uploaded.id, url: uploaded.url, focusX: 50, focusY: 50 });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e));
    } finally {
      setStatus("idle");
    }
  }

  function focusAt(e: PointerEvent<HTMLDivElement>) {
    const box = picker.current!.getBoundingClientRect();
    setDraft((d) => d && { ...d, focusX: clamp(((e.clientX - box.left) / box.width) * 100), focusY: clamp(((e.clientY - box.top) / box.height) * 100) });
  }

  function nudge(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 10 : 2;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = move[e.key];
    if (!m) return;
    e.preventDefault();
    setDraft((d) => d && { ...d, focusX: clamp(d.focusX + m[0]), focusY: clamp(d.focusY + m[1]) });
  }

  const busy = status !== "idle" || pending;
  const unchanged =
    !extraChanged &&
    draft?.imageId === current?.imageId && draft?.focusX === current?.focusX && draft?.focusY === current?.focusY;
  const chooser = (
    <label className={`button secondary file-button${busy ? " disabled" : ""}`}>
      {draft ? "Replace image" : "Upload image"}
      <input type="file" accept="image/*" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
    </label>
  );

  return (
    <div
      className={`header-editor${dragOver ? " drag-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (!busy) upload(e.dataTransfer.files[0]);
      }}
    >
      {draft ? (
        <div className="header-editor-grid">
          <div>
            <p className="muted small-inline">Click or drag on the picture to set the focal point. It stays in view however the header is cropped.</p>
            <div
              ref={picker}
              className="focus-picker"
              tabIndex={0}
              role="group"
              aria-label={`Focal point ${draft.focusX}% across, ${draft.focusY}% down. Arrow keys move it; hold Shift for bigger steps.`}
              onPointerDown={(e) => {
                dragging.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                focusAt(e);
              }}
              onPointerMove={(e) => dragging.current && focusAt(e)}
              onPointerUp={() => (dragging.current = false)}
              onKeyDown={nudge}
            >
              <img src={draft.url} alt="" draggable={false} />
              <span className="focus-marker" style={{ left: `${draft.focusX}%`, top: `${draft.focusY}%` }} />
            </div>
          </div>
          <div className="header-previews">
            {SHAPES[shape].map((s) => (
              <figure key={s.className}>
                <div className={`preview ${s.className}`} style={heroStyle(draft)} />
                <figcaption>{s.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      ) : (
        <p className="muted">No header image yet. Upload one, or drop a picture here. It’s converted to WebP and shrunk to fit before uploading.</p>
      )}

      {status !== "idle" && <p className="muted">{status === "preparing" ? "Preparing the picture…" : "Uploading…"}</p>}
      {children}
      {uploadError && <p className="error">{uploadError}</p>}
      {error && <p className="error">{error.message}</p>}

      <div className="row">
        {draft && (
          <button disabled={busy || unchanged} onClick={() => onSave({ imageId: draft.imageId, focusX: draft.focusX, focusY: draft.focusY })}>
            {saveLabel}
          </button>
        )}
        {chooser}
        {current && canRemove && (
          <button className="secondary" disabled={busy} onClick={() => onSave({ imageId: null })}>
            Remove image
          </button>
        )}
        <button className="secondary" disabled={pending} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

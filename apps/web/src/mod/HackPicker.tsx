import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";

/** Choose one or more hacks by abbreviation. Typing a new abbreviation creates that hack on save. */
export function HackPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const hacks = useQuery({ queryKey: ["hacks"], queryFn: api.hacks });
  const [text, setText] = useState("");
  const known = new Set(hacks.data?.map((h) => h.abbreviation));
  const add = () => {
    const abbr = text.trim();
    if (abbr && !value.includes(abbr)) onChange([...value, abbr]);
    setText("");
  };
  return (
    <div className="stack">
      <div className="row">
        {value.map((abbr) => (
          <span key={abbr} className="chip">
            {abbr}
            {!known.has(abbr) && <span className="muted"> (new)</span>}
            <button type="button" className="link-button" aria-label={`Remove ${abbr}`} onClick={() => onChange(value.filter((v) => v !== abbr))}>
              ×
            </button>
          </span>
        ))}
        {value.length === 0 && <span className="muted">No hack</span>}
      </div>
      <div className="row">
        <input
          list="hack-options"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Hack abbreviation, e.g. TWDE"
        />
        <datalist id="hack-options">
          {hacks.data?.map((h) => (
            <option key={h.id} value={h.abbreviation}>
              {h.name ?? ""}
            </option>
          ))}
        </datalist>
        <button type="button" className="secondary" onClick={add} disabled={!text.trim()}>
          Add hack
        </button>
      </div>
    </div>
  );
}

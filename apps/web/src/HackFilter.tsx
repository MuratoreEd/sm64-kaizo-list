import type { HackSummary } from "@kaizo/shared";
import { useId, useMemo, useRef, useState } from "react";
import { hackLabel } from "./starFilter";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Hack filter as a type-to-filter combobox: matches abbreviation and full name, shows each hack's
 * star count. There are ~190 hacks, too many for a plain dropdown. `value` is an abbreviation or "".
 */
export function HackFilter({
  hacks,
  value,
  onChange,
}: {
  hacks: (HackSummary & { count: number })[];
  value: string;
  onChange: (abbreviation: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null); // null: not typing, show the picked hack
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const picked = hacks.find((h) => h.abbreviation === value);

  const matches = useMemo(() => {
    const q = fold(text ?? "").trim();
    if (!q) return hacks;
    // Abbreviations that start with the text first, then any other match.
    const hits = hacks.filter((h) => fold(`${h.abbreviation} ${h.name ?? ""}`).includes(q));
    return [...hits.filter((h) => fold(h.abbreviation).startsWith(q)), ...hits.filter((h) => !fold(h.abbreviation).startsWith(q))];
  }, [hacks, text]);

  const choose = (h: HackSummary | null) => {
    onChange(h?.abbreviation ?? "");
    setText(null);
    setOpen(false);
  };

  return (
    <div className="combobox">
      <input
        ref={input}
        role="combobox"
        aria-label="Filter by hack"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && matches[active] ? `${id}-${matches[active]!.id}` : undefined}
        placeholder="All hacks"
        value={text ?? (picked ? `${hackLabel(picked)} (${picked.count})` : value)}
        onFocus={(e) => {
          setOpen(true);
          e.target.select();
        }}
        onBlur={() => {
          setOpen(false);
          setText(null);
        }}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
          if (e.target.value === "") onChange("");
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(matches.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            if (!open) return;
            e.preventDefault();
            if (matches[active]) choose(matches[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
            setText(null);
          }
        }}
      />
      {value && (
        <button type="button" className="combobox-clear" aria-label="Show all hacks" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(null)}>
          ×
        </button>
      )}
      {open && (
        <ul className="combobox-list" id={`${id}-list`} role="listbox">
          {matches.length === 0 && <li className="muted">No hack matches.</li>}
          {matches.slice(0, 60).map((h, i) => (
            <li
              key={h.id}
              id={`${id}-${h.id}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? "active" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(h)}
            >
              <strong>{h.abbreviation}</strong>
              {h.name && <span className="muted"> – {h.name}</span>} <span className="muted">({h.count})</span>
            </li>
          ))}
          {matches.length > 60 && <li className="muted">{matches.length - 60} more: keep typing…</li>}
        </ul>
      )}
    </div>
  );
}

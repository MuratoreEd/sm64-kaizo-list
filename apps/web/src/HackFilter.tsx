import type { HackSummary } from "@kaizo/shared";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { plural } from "./format";
import { hackLabel } from "./starFilter";

const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Hack filter as a type-to-filter combobox: matches abbreviation and full name, shows each hack's
 * star count. There are ~190 hacks, too many for a plain dropdown. `value` is an abbreviation or "".
 */
export function HackFilter({
  hacks,
  value,
  onChange,
  label = "Filter by hack",
  placeholder = "All hacks",
}: {
  hacks: (HackSummary & { count: number })[];
  value: string;
  onChange: (abbreviation: string) => void;
  label?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null); // null: not typing, show the picked hack
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const picked = hacks.find((h) => h.abbreviation === value);

  const matches = useMemo(() => {
    const q = fold(text ?? "").trim();
    // Nothing typed: the hacks with the most stars first, the ones people look for most.
    if (!q)
      return [...hacks].sort(
        (a, b) =>
          b.count - a.count || a.abbreviation.localeCompare(b.abbreviation),
      );
    // Abbreviations that start with the text first, then any other match.
    const hits = hacks.filter((h) =>
      fold(`${h.abbreviation} ${h.name ?? ""}`).includes(q),
    );
    return [
      ...hits.filter((h) => fold(h.abbreviation).startsWith(q)),
      ...hits.filter((h) => !fold(h.abbreviation).startsWith(q)),
    ];
  }, [hacks, text]);

  // Keep the highlighted option in view while moving through the list with the arrow keys.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (open)
      list.current
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (h: HackSummary | null) => {
    onChange(h?.abbreviation ?? "");
    setText(null);
    setOpen(false);
  };

  return (
    <div className="combobox">
      <div className="combobox-field">
        <input
          ref={input}
          role="combobox"
          aria-autocomplete="list"
          aria-label={label}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={
            open && matches[active] ? `${id}-${matches[active]!.id}` : undefined
          }
          placeholder={placeholder}
          value={
            text ??
            (picked
              ? `${picked.abbreviation} · ${plural(picked.count, "star")}`
              : value)
          }
          title={picked ? hackLabel(picked) : undefined}
          // Opens on intent (a click, typing or the down arrow), not on focus, so tabbing past it doesn't
          // drop a long list over the results.
          onFocus={(e) => {
            setActive(0);
            e.target.select();
          }}
          onClick={() => setOpen(true)}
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
              setActive((a) =>
                Math.min(Math.min(matches.length, 60) - 1, a + 1),
              );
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
          <button
            type="button"
            className="combobox-clear"
            aria-label={value ? `Clear ${label.toLowerCase()}` : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(null)}
          >
            ×
          </button>
        )}
      </div>
      {open && (
        <ul
          className="combobox-list"
          id={`${id}-list`}
          role="listbox"
          ref={list}
        >
          {matches.length === 0 && <li className="muted">No hack matches.</li>}
          {matches.slice(0, 60).map((h, i) => (
            <li
              key={h.id}
              id={`${id}-${h.id}`}
              role="option"
              aria-selected={i === active}
              className={
                [i === active && "active", h.count === 0 && "none"]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(h)}
            >
              <strong>{h.abbreviation}</strong>
              {h.name && <span className="muted"> – {h.name}</span>}{" "}
              <span className="muted">({h.count})</span>
            </li>
          ))}
          {matches.length > 60 && (
            <li className="muted">{matches.length - 60} more: keep typing…</li>
          )}
        </ul>
      )}
    </div>
  );
}

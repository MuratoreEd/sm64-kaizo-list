import type { ReactNode } from "react";
import { useFeature } from "./features";

/** Today where the visitor is, as "2027-01-05". */
export function localToday() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

/** "Date cleared", with a Today button. Optional unless `required`: only dated clears count in games. */
export function DateField({
  label = "Date cleared",
  value,
  onChange,
  required = false,
  hint,
}: {
  label?: string;
  value: string;
  onChange: (date: string) => void;
  required?: boolean;
  hint?: ReactNode;
}) {
  const games = useFeature("games");
  const help = hint ?? (required ? "The day you beat it again." : games && "Add the date if you want it to count in games.");
  return (
    <div className="field">
      <label>
        <span>
          {label} {!required && <span className="muted small-inline">(optional)</span>}
        </span>
        <input type="date" value={value} onChange={(e) => onChange(e.target.value)} required={required} />
      </label>
      <div>
        <button type="button" className="secondary small" onClick={() => onChange(localToday())}>
          Today
        </button>
      </div>
      {help && <span className="muted small-inline">{help}</span>}
    </div>
  );
}

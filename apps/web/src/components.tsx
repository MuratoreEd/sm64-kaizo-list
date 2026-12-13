import { tierLabel, tierRange, type IdentityProvider, type PlayerSummary } from "@kaizo/shared";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "./api";

/** Picks a tier step, hardest first ("High 12" … "Low 1"), up to a few steps past the hardest on the list. */
export function TierSelect({ value, onChange }: { value: string; onChange: (tier: string) => void }) {
  const top = Math.max(36, (Number(value) || 1) + 3);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} required>
      {tierRange(1, top).map((t) => (
        <option key={t} value={t}>
          {tierLabel(t)}
        </option>
      ))}
    </select>
  );
}

/** Renders loading / error states for a query, then `children(data)`. */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isPending) return <p className="muted">Loading…</p>;
  if (query.isError) return <p className="error">Couldn’t load: {query.error.message}</p>;
  return <>{children(query.data)}</>;
}

export const PROVIDER_LABEL: Record<IdentityProvider, string> = { discord: "Discord", email: "Email" };

/** "Discord: name", or just "Email" where the address is hidden (mods don't see it). */
export const identityLabel = (i: { provider: IdentityProvider; username: string | null }) =>
  i.username ? `${PROVIDER_LABEL[i.provider]}: ${i.username}` : PROVIDER_LABEL[i.provider];

export function Avatar({ url, name, size = 24 }: { url: string | null; name: string; size?: number }) {
  return url ? (
    <img className="avatar" src={url} alt="" width={size} height={size} />
  ) : (
    <span className="avatar placeholder" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Type-to-search player picker. */
export function PlayerPicker({
  onPick,
  placeholder = "Search players…",
  autoFocus,
}: {
  onPick: (p: PlayerSummary) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const search = useDebounced(text.trim(), 250);
  const query = useQuery({ queryKey: ["player-search", search], queryFn: () => api.searchPlayers(search), enabled: search.length > 0 });
  return (
    <div className="picker">
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} />
      {search && (
        <ul className="picker-results">
          {query.isPending && <li className="muted">Searching…</li>}
          {query.data?.length === 0 && <li className="muted">No players match “{search}”.</li>}
          {query.data?.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  onPick(p);
                  setText("");
                }}
              >
                {p.displayName}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

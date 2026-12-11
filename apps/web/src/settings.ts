import { useSyncExternalStore } from "react";

/**
 * Display settings, kept in this browser (localStorage), so they apply before anything loads and work
 * the same signed in or out. Changed on the account page's Settings tab.
 */
export interface Settings {
  /** Dark by default. */
  theme: "dark" | "light";
  /** The list's "Legacy" column: each star's rating in the Google Sheet. Hidden by default. */
  legacyColumn: boolean;
}

const KEY = "kaizo64.settings";
const DEFAULTS: Settings = { theme: "dark", legacyColumn: false };

function read(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    return {
      theme: raw.theme === "light" ? "light" : "dark",
      legacyColumn: raw.legacyColumn === true,
    };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

/** index.html sets this before the first paint too (same key), so the page never flashes the wrong theme. */
function applyTheme() {
  document.documentElement.dataset.theme = current.theme;
}
applyTheme();

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  applyTheme();
  for (const l of listeners) l();
}

// Another tab changed them.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  current = read();
  applyTheme();
  for (const l of listeners) l();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useSettings = () => useSyncExternalStore(subscribe, () => current);

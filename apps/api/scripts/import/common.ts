import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { clean, slugify } from "../../src/slug";

export { clean, slugify };

/** Repo-level data folder: list file, overrides, cache, import output. */
export const DATA_DIR = fileURLToPath(new URL("../../../../data/", import.meta.url));
export const dataPath = (name: string) => DATA_DIR + name;

export const IMPORT_FILE = dataPath("import.json");
export const REPORT_FILE = dataPath("import-report.md");
export const OVERRIDES_FILE = dataPath("overrides.json");
export const CACHE_DIR = dataPath("cache/");

export interface ImportedStar {
  /** Order in the source list (1 = hardest). Only used to key and report stars; the site has no positions. */
  position: number;
  stage: string;
  name: string;
  /** On the old decimal scale (e.g. 6.5). `siteTier` converts it. */
  tier: number | null;
  hacks: string[];
  sourceUrl: string | null;
  description: string | null;
  completions: { player: string; videoUrl: string | null }[];
}

export interface ImportFile {
  generatedAt: string;
  hacks: { abbreviation: string; name: string | null }[];
  players: { name: string; aliases: string[] }[];
  stars: ImportedStar[];
}

export interface Overrides {
  /** "Stage - Star" exactly as in top120.tsv → star page URL, or null for "no page, import with no completions". */
  starPages: Record<string, string | null>;
  /** Player name as written on the site (case-insensitive) → the name to use. Merges duplicates. */
  players: Record<string, string>;
  /** Hack abbreviation → full name. */
  hacks: Record<string, string>;
  /** "Stage - Star" → extra completions to add, in order (for stars the archive lacks). */
  completions: Record<string, { player: string; videoUrl?: string | null }[]>;
}

export function readOverrides(): Overrides {
  const empty: Overrides = { starPages: {}, players: {}, hacks: {}, completions: {} };
  if (!existsSync(OVERRIDES_FILE)) return empty;
  const raw = JSON.parse(readFileSync(OVERRIDES_FILE, "utf8")) as Partial<Overrides>;
  return { ...empty, ...raw };
}

export function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true });
}

/** Loose comparison key: lowercase letters and digits only, accents removed, British spellings folded. */
export function looseKey(s: string): string {
  return clean(s)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/colour/g, "color")
    .replace(/towards/g, "toward")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Levenshtein-based similarity in [0, 1]. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[b.length]! / Math.max(a.length, b.length);
}

/**
 * Old decimal tier (the Kaizo 64 Archive's scale, as in import.json and the sheet) to the site's
 * whole-number tiers: each old half-step is one tier, round(2 × old) − 1, at least 1. Stars without a
 * tier go on the floor. Same mapping as migration 0012.
 */
export const siteTier = (old: number | null) => (old == null ? 1 : Math.max(1, Math.round(2 * old) - 1));

// ---------- the Google Sheet ----------

const SHEET_ID = "10EB3izhiRCllYq-unhXnWqM0o70NZXyuFtZvuyGHoSQ";
/** The monthly "sorted list" snapshot tab. */
export const SORTED_GID = "217150270";

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += c, i++;
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field), rows.push(row), (row = []), (field = "");
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  return rows;
}

/** A tab of the sheet as rows of cells: downloaded (it's shared as "anyone with the link"), or from a CSV file. */
export async function readSheet(gid = SORTED_GID, file?: string): Promise<string[][]> {
  if (file) return parseCsv(readFileSync(file, "utf8"));
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
  const res = await fetch(url);
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("csv")) {
    throw new Error(`Couldn't download the sheet (HTTP ${res.status}). Is it still shared as "anyone with the link"?`);
  }
  return parseCsv(await res.text());
}

import { MIN_TIER, tierFromRating } from "@kaizo/shared";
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
  /** On the sheet's decimal scale (e.g. 6.5), kept as the star's legacy tier. `siteTier` converts it. */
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
 * Decimal tier (the Kaizo 64 Archive's and the sheet's scale, as in import.json) to the site's tier
 * step: the third of its whole tier it falls in (tierFromRating; 6.2 → High 6). Stars without a tier
 * go on the floor.
 */
export const siteTier = (old: number | null) => (old == null ? MIN_TIER : tierFromRating(old));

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

// ---------- matching the sheet's sorted list to the site ----------

export interface SheetRow {
  rank: string;
  stage: string;
  name: string;
  course: string;
  starNo: string;
  hack: string;
  /** The sheet's rating (average of its raters), decimal. */
  rating: number | null;
}

/** The sorted tab's star rows, below its "Rank, , Level name, Star name, …" header. */
export function sheetRows(rows: string[][]): SheetRow[] {
  const headerAt = rows.findIndex((r) => r[0]?.trim() === "Rank" && /level/i.test(r[2] ?? ""));
  if (headerAt < 0) throw new Error('No "Rank, , Level name, Star name, …" header row found in the sheet.');
  return rows
    .slice(headerAt + 1)
    .map((r) => {
      const rating = Number.parseFloat(r[7] ?? "");
      return {
        rank: clean(r[0] ?? ""),
        stage: clean(r[2] ?? ""),
        name: clean(r[3] ?? ""),
        course: clean(r[4] ?? ""),
        starNo: clean(r[5] ?? ""),
        hack: clean(r[6] ?? ""),
        rating: Number.isFinite(rating) ? rating : null,
      };
    })
    .filter((s) => s.stage && s.name && s.stage !== "-");
}

/** Site stars the sheet names differently: "Stage - Star" on the site → as in the sheet. */
export const SHEET_NAMES: Record<string, string> = {
  "CNH c3 - Star": "Create New Hack - Course 3 Star",
  "CNH c4 - Star": "Create New Hack - Course 4 Star",
  "Tsucnent's Green - Red Coins But Green": "Tsucnent's Dream But Green - Red Coins But Green",
};

/**
 * Pairs site stars with sheet rows. Names match loosely (looseKey), after SHEET_NAMES. The same stage
 * and star name in different hacks are different stars: a site star takes the row with one of its
 * hacks, or the only row with its name. Each row is used once. `duplicates` are rows listed twice
 * (same stage, star and hack).
 */
export function matchSheet<T extends { stage: string; name: string; hacks: string }>(sheet: SheetRow[], site: T[]) {
  const keyOf = (stage: string, name: string) => looseKey(`${stage} - ${name}`);
  const groups = new Map<string, SheetRow[]>();
  const duplicates: SheetRow[] = [];
  for (const s of sheet) {
    const group = groups.get(keyOf(s.stage, s.name)) ?? [];
    if (group.some((g) => looseKey(g.hack) === looseKey(s.hack))) {
      duplicates.push(s);
      continue;
    }
    group.push(s);
    groups.set(keyOf(s.stage, s.name), group);
  }
  const used = new Set<SheetRow>();
  const pairs = new Map<T, SheetRow>();
  for (const d of site) {
    const [stage, name] = SHEET_NAMES[`${d.stage} - ${d.name}`]?.split(" - ") ?? [d.stage, d.name];
    const group = groups.get(keyOf(stage!, name!)) ?? [];
    const dbHacks = new Set(d.hacks.split("/").map((x) => looseKey(x)).filter(Boolean));
    const free = group.filter((g) => !used.has(g));
    const hit = free.find((g) => dbHacks.has(looseKey(g.hack))) ?? (group.length === 1 ? free[0] : undefined);
    if (!hit) continue;
    used.add(hit);
    pairs.set(d, hit);
  }
  const unused = sheet.filter((s) => !used.has(s) && !duplicates.includes(s));
  return { pairs, unused, duplicates };
}

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Repo-level data folder: list file, overrides, cache, import output. */
export const DATA_DIR = fileURLToPath(new URL("../../../../data/", import.meta.url));
export const dataPath = (name: string) => DATA_DIR + name;

export const IMPORT_FILE = dataPath("import.json");
export const REPORT_FILE = dataPath("import-report.md");
export const OVERRIDES_FILE = dataPath("overrides.json");
export const CACHE_DIR = dataPath("cache/");

export interface ImportedStar {
  position: number;
  stage: string;
  name: string;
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

/** Strips zero-width characters, odd whitespace and stray replacement chars the site sprinkles in. */
export function clean(s: string): string {
  return s
    .replace(/[​-‍⁠﻿�]/g, "")
    .replace(/\s+/g, " ")
    .trim();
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

/** URL-safe slug that keeps non-Latin letters (e.g. Japanese names). */
export function slugify(s: string): string {
  return clean(s)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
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

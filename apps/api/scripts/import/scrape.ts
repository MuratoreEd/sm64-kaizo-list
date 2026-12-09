// Builds data/import.json (+ data/import-report.md) from:
//   - data/top120.tsv           #1–120: order, stage/star names, hacks, tiers (the source of truth for the list)
//   - data/top 120-360.txt      #121 onwards, same idea (extra course/star-number columns are ignored)
//   - data/sheet-new.tsv        stars from the Google Sheet not on the site yet (from import:sheet)
//   - the Kaizo 64 Archive site completions and descriptions, one page per star
//   - data/overrides.json       your manual fixes; edit it and re-run until the report is clean
//
// Pages are cached in data/cache/, so re-runs are instant. Pass --refresh to re-download.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parse, type HTMLElement } from "node-html-parser";
import {
  CACHE_DIR,
  IMPORT_FILE,
  REPORT_FILE,
  clean,
  dataPath,
  ensureDir,
  looseKey,
  readOverrides,
  similarity,
  type ImportFile,
  type ImportedStar,
} from "./common";

const LIST_URL = "https://sites.google.com/view/kaizo64archive/hardest-kaizo-stars/list";
const LIST_FILE = dataPath("top120.tsv");
/** #121 onwards. Columns: stage, star, course, star number, hack, tier. */
const EXTENDED_FILE = dataPath("top 120-360.txt");
/** Stars from the Google Sheet that aren't on the site yet, written by import:sheet. Same columns. */
const SHEET_NEW_FILE = dataPath("sheet-new.tsv");
const REFRESH = process.argv.includes("--refresh");
const FUZZY_THRESHOLD = 0.8;

// ---------- fetching (cached, polite) ----------

let lastFetch = 0;
async function fetchCached(url: string): Promise<string> {
  ensureDir(CACHE_DIR);
  const file = CACHE_DIR + createHash("sha1").update(url).digest("hex").slice(0, 16) + ".html";
  if (!REFRESH && existsSync(file)) return readFileSync(file, "utf8");

  for (let attempt = 1; ; attempt++) {
    const wait = lastFetch + 1000 - Date.now(); // at most one request per second
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastFetch = Date.now();
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (kaizo-list-importer)" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      writeFileSync(file, html);
      return html;
    } catch (err) {
      if (attempt >= 3) throw new Error(`Failed to fetch ${url}: ${(err as Error).message}`);
      console.warn(`  retrying ${url} (${(err as Error).message})`);
    }
  }
}

// ---------- parsing ----------

interface ListRow {
  position: number;
  stage: string;
  name: string;
  hacks: string[];
  tier: number | null;
  /** "Stage - Star", the key used in overrides.json */
  label: string;
}

function readList(): ListRow[] {
  const rows: Omit<ListRow, "position">[] = [];
  const seen = new Set<string>();
  const add = (stage: string, name: string, hack: string, tier: string) => {
    const label = `${stage} - ${name}`;
    const hacks = hack.split("/").map(clean).filter(Boolean);
    // The extended file's first row repeats #120. The same stage/name in another hack is another star.
    const id = `${label} [${hacks.join("/")}]`.toLowerCase();
    if (seen.has(id)) return;
    seen.add(id);
    const t = Number.parseFloat(tier);
    rows.push({ stage, name, hacks, tier: Number.isFinite(t) ? t : null, label });
  };
  const lines = (file: string) => readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim());

  // Main list: a header row, then stage, star, hack, tier.
  for (const line of lines(LIST_FILE).slice(1)) {
    const [stage = "", name = "", hack = "", tier = ""] = line.split("\t").map(clean);
    add(stage, name, hack, tier);
  }
  // Extended list, then new stars from the sheet: no header; stage, star, course, star number, hack, tier.
  for (const file of [EXTENDED_FILE, SHEET_NEW_FILE]) {
    if (!existsSync(file)) continue;
    for (const line of lines(file)) {
      const [stage = "", name = "", , , hack = "", tier = ""] = line.split("\t").map(clean);
      add(stage, name, hack, tier);
    }
  }
  return rows.map((r, i) => ({ ...r, position: i + 1 }));
}

interface SiteEntry {
  title: string;
  hackLabel: string;
  rating: string;
  url: string;
}

function parseSiteList(html: string): SiteEntry[] {
  const root = parse(html);
  const out: SiteEntry[] = [];
  const seen = new Set<string>();
  for (const p of root.querySelectorAll("p")) {
    const text = clean(p.text);
    const m = text.match(/^(.+?)\s*\[([^\]]+)\]\s*\(([^)]*)\)/);
    if (!m) continue;
    const link = p.querySelectorAll("a").find((a) => (a.getAttribute("href") ?? "").includes("/hardest-kaizo-stars/"));
    const href = link?.getAttribute("href");
    if (!href) continue;
    const url = new URL(href, LIST_URL).toString();
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ title: clean(m[1]!), hackLabel: clean(m[2]!), rating: clean(m[3]!), url });
  }
  return out;
}

interface StarPage {
  description: string | null;
  completions: { player: string; videoUrl: string | null }[];
}

function parseStarPage(html: string): StarPage {
  const root = parse(html);
  const nodes = root.querySelectorAll("h1, h2, h3, h4, h5, h6, p, li");
  let section: "none" | "description" | "completions" = "none";
  const description: string[] = [];
  const completions: StarPage["completions"] = [];

  for (const el of nodes) {
    const tag = el.tagName.toLowerCase();
    const text = clean(el.text);
    if (/^h\d$/.test(tag)) {
      if (/^descriptions?\b/i.test(text)) section = "description";
      else if (/^completions?\b/i.test(text)) section = "completions";
      else section = "none";
      continue;
    }
    if (!text) continue;
    if (section === "completions" && tag === "li" && !hasAncestor(el, "li")) {
      const link = el.querySelector("a");
      completions.push({ player: text, videoUrl: link?.getAttribute("href") ?? null });
    } else if (section === "description" && tag === "p" && !hasAncestor(el, "li")) {
      description.push(text);
    }
  }
  return { description: description.length ? description.join("\n\n") : null, completions };
}

function hasAncestor(el: HTMLElement, tag: string): boolean {
  for (let p = el.parentNode; p; p = p.parentNode) if (p.tagName?.toLowerCase() === tag) return true;
  return false;
}

// ---------- main ----------

const overrides = readOverrides();
const list = readList();
console.log(`Read ${list.length} stars from the list files`);

console.log("Fetching the archive's list page…");
const site = parseSiteList(await fetchCached(LIST_URL));
console.log(`Found ${site.length} stars on the archive's list page`);
const siteKeys = site.map((s) => looseKey(s.title));

type Match =
  | { kind: "exact" | "override"; entry: SiteEntry | null }
  | { kind: "fuzzy"; entry: SiteEntry; score: number }
  | { kind: "none"; candidates: { entry: SiteEntry; score: number }[] };

const matches = new Map<number, Match>();
const usedUrls = new Set<string>();
// Pass 1: overrides and exact matches.
for (const row of list) {
  if (row.label in overrides.starPages) {
    const url = overrides.starPages[row.label];
    const entry = url ? (site.find((s) => s.url === url) ?? { title: row.label, hackLabel: "", rating: "", url }) : null;
    matches.set(row.position, { kind: "override", entry });
    if (entry) usedUrls.add(entry.url);
    continue;
  }
  // A title can be on several archive pages (or list rows) when the star is in more than one hack:
  // prefer the page whose hack matches, and never give one page to two stars.
  const key = looseKey(row.label);
  const free = site.filter((s, i) => siteKeys[i] === key && !usedUrls.has(s.url));
  const rowHacks = row.hacks.map(looseKey);
  const pick = free.find((s) => rowHacks.includes(looseKey(s.hackLabel))) ?? (free.length === 1 ? free[0] : undefined);
  const exact = pick ? site.indexOf(pick) : -1;
  if (exact >= 0) {
    matches.set(row.position, { kind: "exact", entry: site[exact]! });
    usedUrls.add(site[exact]!.url);
  }
}
// Pass 2: fuzzy, only against pages no other star already claimed.
for (const row of list) {
  if (matches.has(row.position)) continue;
  const key = looseKey(row.label);
  const ranked = site
    .map((entry, i) => ({ entry, score: usedUrls.has(entry.url) ? 0 : similarity(key, siteKeys[i]!) }))
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (best && best.score >= FUZZY_THRESHOLD) {
    matches.set(row.position, { kind: "fuzzy", ...best });
    usedUrls.add(best.entry.url);
  }
  else matches.set(row.position, { kind: "none", candidates: ranked.slice(0, 3) });
}

const pages = [...matches.values()].filter((m) => m.kind !== "none" && m.entry).length;
console.log(`Fetching ${pages} star pages (cached pages are instant; new ones ~1/sec)…`);

/** Archive notes appended to a player name, e.g. "amsix (upload missing)". */
const NOTE_RE = /\s*\(((?:upload|video)[^)]*missing|no video|[^)]*\bmissing\b[^)]*)\)\s*$/i;
/** House style for Japanese players: "日本語(Romaji)", no space, ASCII parentheses. */
function formatJapaneseName(name: string): string {
  const m = name.match(/^(.*?[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}].*?)\s*[(（]\s*([^)）]+?)\s*[)）]\s*$/u);
  return m ? `${m[1]!.trim()}(${m[2]})` : name;
}
const rawName = new WeakMap<object, string>();
const stars: ImportedStar[] = [];
const noCompletions: string[] = [];
const manualAdded: string[] = [];
for (const row of list) {
  const match = matches.get(row.position)!;
  const entry = match.kind === "none" ? null : match.entry;
  let page: StarPage = { description: null, completions: [] };
  if (entry) {
    page = parseStarPage(await fetchCached(entry.url));
    if (page.completions.length === 0) noCompletions.push(`#${row.position} ${row.label} — ${entry.url}`);
  }
  for (const c of page.completions) {
    const note = c.player.match(NOTE_RE);
    if (note) {
      c.player = clean(c.player.replace(NOTE_RE, ""));
      if (/missing|no video/i.test(note[1]!)) c.videoUrl = null;
    }
  }
  const manual = overrides.completions[row.label] ?? [];
  if (manual.length) manualAdded.push(`#${row.position} ${row.label}: ${manual.map((m) => m.player).join(", ")}`);
  page.completions.push(...manual.map((m) => ({ player: m.player, videoUrl: m.videoUrl ?? null })));
  stars.push({
    position: row.position,
    stage: row.stage,
    name: row.name,
    tier: row.tier,
    hacks: row.hacks,
    sourceUrl: entry?.url ?? null,
    description: page.description,
    completions: page.completions,
  });
}

// ---------- players: apply overrides, merge spellings that differ only in case/punctuation ----------

const lowerOverrides = new Map(Object.entries(overrides.players).map(([k, v]) => [k.toLowerCase(), v]));
const spellings = new Map<string, Map<string, number>>(); // looseKey -> spelling -> count
for (const star of stars) {
  for (const c of star.completions) {
    rawName.set(c, c.player);
    const formatted = formatJapaneseName(c.player);
    c.player = lowerOverrides.get(formatted.toLowerCase()) ?? lowerOverrides.get(c.player.toLowerCase()) ?? formatted;
    const key = looseKey(c.player) || c.player;
    const m = spellings.get(key) ?? new Map<string, number>();
    m.set(c.player, (m.get(c.player) ?? 0) + 1);
    spellings.set(key, m);
  }
}
const canonical = new Map<string, string>(); // looseKey -> chosen spelling (most used)
const autoMerged: string[] = [];
for (const [key, m] of spellings) {
  const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
  canonical.set(key, sorted[0]![0]);
  if (sorted.length > 1) autoMerged.push(`${sorted.map(([s, n]) => `"${s}" (${n})`).join(", ")} → **${sorted[0]![0]}**`);
}
/** Every spelling the archive used for a player, other than the final name. */
const aliasesByPlayer = new Map<string, Set<string>>();
const duplicateClears: string[] = [];
for (const star of stars) {
  const seenOnStar = new Set<string>();
  star.completions = star.completions.filter((c) => {
    const name = canonical.get(looseKey(c.player) || c.player)!;
    const raw = rawName.get(c)!;
    if (raw !== name) {
      const set = aliasesByPlayer.get(name) ?? new Set();
      set.add(raw);
      aliasesByPlayer.set(name, set);
    }
    c.player = name;
    if (seenOnStar.has(name)) {
      duplicateClears.push(`#${star.position} ${star.stage} - ${star.name}: "${raw}" (already listed as ${name})`);
      return false;
    }
    seenOnStar.add(name);
    return true;
  });
}

const playerNames = [...new Set(canonical.values())].sort((a, b) => a.localeCompare(b));
const similarPlayers: string[] = [];
for (let i = 0; i < playerNames.length; i++) {
  for (let j = i + 1; j < playerNames.length; j++) {
    const a = looseKey(playerNames[i]!);
    const b = looseKey(playerNames[j]!);
    if (Math.min(a.length, b.length) >= 4 && (similarity(a, b) >= 0.8 || a.startsWith(b) || b.startsWith(a))) {
      similarPlayers.push(`"${playerNames[i]}" vs "${playerNames[j]}"`);
    }
  }
}
// "あやだか (ayadaka)" style names vs a plain "Ayadaka" elsewhere.
const latinPart = (n: string) => n.match(/[(（]([^)）]+)[)）]\s*$/)?.[1];
for (const n of playerNames) {
  const inner = latinPart(n);
  if (!inner) continue;
  for (const other of playerNames) {
    if (other === n) continue;
    const a = looseKey(inner);
    const b = looseKey(latinPart(other) ?? other);
    if (a.length >= 3 && (a === b || (Math.min(a.length, b.length) >= 4 && similarity(a, b) >= 0.8))) {
      const [x, y] = [n, other].sort((p, q) => p.localeCompare(q));
      similarPlayers.push(`"${x}" vs "${y}"`);
    }
  }
}
similarPlayers.splice(0, similarPlayers.length, ...new Set(similarPlayers));
const isJpWithRomaji = (n: string) => /^[^()（）]+\s?[(（][\p{Script=Latin}\d_ .-]+[)）]$/u.test(n);
const oddNames = playerNames.filter((n) => (!isJpWithRomaji(n) && /[()[\]:;|]|\s-\s|https?:/i.test(n)) || n.length > 30);
const noVideo = stars.flatMap((s) =>
  s.completions.filter((c) => !c.videoUrl).map((c) => `#${s.position} ${s.stage} - ${s.name}: ${c.player}`),
);

// ---------- output ----------

const hackAbbrs = [...new Set(stars.flatMap((s) => s.hacks))].sort((a, b) => a.localeCompare(b));
const out: ImportFile = {
  generatedAt: new Date().toISOString(),
  hacks: hackAbbrs.map((abbreviation) => ({ abbreviation, name: overrides.hacks[abbreviation] ?? null })),
  players: playerNames.map((name) => ({ name, aliases: [...(aliasesByPlayer.get(name) ?? [])].sort() })),
  stars,
};
writeFileSync(IMPORT_FILE, JSON.stringify(out, null, 2) + "\n");

const unmatched = list.filter((r) => matches.get(r.position)!.kind === "none");
const fuzzy = list.filter((r) => matches.get(r.position)!.kind === "fuzzy");
const section = (title: string, help: string, lines: string[]) =>
  `## ${title} (${lines.length})\n\n${help}\n\n${lines.length ? lines.map((l) => `- ${l}`).join("\n") : "_None._"}\n`;

const report = [
  `# Import report`,
  ``,
  `Generated ${out.generatedAt}. ${stars.length} stars, ${playerNames.length} players, ` +
    `${stars.reduce((n, s) => n + s.completions.length, 0)} completions, ${hackAbbrs.length} hacks.`,
  ``,
  `Fix things by editing \`data/overrides.json\`, then re-run \`npm run import:scrape\`.`,
  ``,
  section(
    "Stars with no matching archive page",
    'These import with **no completions**. Add `"<Stage - Star>": "<archive page URL>"` to `starPages`, or `null` if the archive really has no page.',
    unmatched.map((r) => {
      const m = matches.get(r.position)!;
      const c = m.kind === "none" ? m.candidates.map((x) => `[${x.entry.title}](${x.entry.url}) ${(x.score * 100).toFixed(0)}%`).join("; ") : "";
      return `#${r.position} \`${r.label}\` [${r.hacks.join("/")}]: closest: ${c}`;
    }),
  ),
  section(
    "Stars confirmed missing from the archive",
    "Pinned to `null` in `starPages`. They have only the completions you add under `completions`.",
    list
      .filter((r) => { const m = matches.get(r.position)!; return m.kind === "override" && !m.entry; })
      .map((r) => `#${r.position} \`${r.label}\` [${r.hacks.join("/")}]: ${(overrides.completions[r.label] ?? []).length} completion(s) added by hand`),
  ),
  section(
    "Fuzzy matches to double-check",
    "Matched despite different spelling. If one is wrong, pin the right page in `starPages`.",
    fuzzy.map((r) => {
      const m = matches.get(r.position) as Extract<Match, { kind: "fuzzy" }>;
      return `#${r.position} \`${r.label}\` → [${m.entry.title}](${m.entry.url}) [${m.entry.hackLabel}] ${(m.score * 100).toFixed(0)}%`;
    }),
  ),
  section(
    "Completions added by hand",
    "From `completions` in overrides.json (for stars the archive doesn't have).",
    manualAdded,
  ),
  section("Matched pages with no completions found", "Either nobody has cleared it, or the page is laid out differently. Worth a look.", noCompletions),
  section(
    "Duplicate clears removed",
    "After merging names, the same person was listed twice on one star; the later entry was dropped.",
    duplicateClears,
  ),
  section(
    "Player names merged automatically",
    "These differ only in capitalisation/punctuation and were treated as one person (most-used spelling wins). Override in `players` if wrong.",
    autoMerged,
  ),
  section(
    "Possibly the same player",
    'Not merged. If two are the same person, add `"<other spelling>": "<name to keep>"` to `players`.',
    similarPlayers,
  ),
  section("Odd-looking player names", "May contain notes or extra text from the archive. Fix with `players` if needed.", oddNames),
  section("Completions without a video link", "Informational.", noVideo),
].join("\n");
writeFileSync(REPORT_FILE, report);

console.log(
  `\nWrote data/import.json and data/import-report.md\n` +
    `  unmatched stars: ${unmatched.length}, fuzzy matches: ${fuzzy.length}, ` +
    `possible duplicate players: ${similarPlayers.length}`,
);

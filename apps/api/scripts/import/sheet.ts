// Finds the stars in the Google Sheet's sorted list that aren't on the site yet, and writes them to
// data/sheet-new.tsv for import:scrape (which then looks up their clears on the archive) and
// import:extend (which adds them). Nothing already on the site is changed.
//
//   npm run import:sheet                  download the sheet's sorted tab and compare
//   npm run import:sheet -- --gid=123     use another tab (the number after gid= in the sheet's address)
//   npm run import:sheet -- --file=x.csv  use a CSV you downloaded yourself
//
// Matching ignores case, punctuation and accents ("Bonds Towards" = "Bonds Toward"). Stars with the
// same stage and name in different hacks are separate stars. Writes data/sheet-report.md.
import { createClient } from "@libsql/client";
import { readFileSync, writeFileSync } from "node:fs";
import { loadEnv } from "../../src/load-env";
import { clean, dataPath, looseKey, similarity, siteTier } from "./common";

const SHEET_ID = "10EB3izhiRCllYq-unhXnWqM0o70NZXyuFtZvuyGHoSQ";
/** The monthly "sorted list" snapshot tab. */
const DEFAULT_GID = "217150270";
export const SHEET_NEW_FILE = dataPath("sheet-new.tsv");
const REPORT = dataPath("sheet-report.md");

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

function parseCsv(text: string): string[][] {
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

async function readSheet(): Promise<string> {
  const file = arg("file");
  if (file) return readFileSync(file, "utf8");
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${arg("gid") ?? DEFAULT_GID}`;
  const res = await fetch(url);
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("csv")) {
    throw new Error(`Couldn't download the sheet (HTTP ${res.status}). Is it still shared as "anyone with the link"?`);
  }
  return res.text();
}

interface SheetRow {
  rank: string;
  stage: string;
  name: string;
  course: string;
  starNo: string;
  hack: string;
  rating: number | null;
}

const rows = parseCsv(await readSheet());
const headerAt = rows.findIndex((r) => r[0]?.trim() === "Rank" && /level/i.test(r[2] ?? ""));
if (headerAt < 0) throw new Error('No "Rank, , Level name, Star name, …" header row found in the sheet.');
const sheet: SheetRow[] = rows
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

const env = loadEnv();
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const dbStars = (
  await client.execute(
    `select s.stage, s.name, s.tier, s.archived_at, group_concat(h.abbreviation, '/') as hacks
     from stars s left join star_hacks sh on sh.star_id = s.id left join hacks h on h.id = sh.hack_id group by s.id`,
  )
).rows.map((r) => ({
  stage: String(r.stage),
  name: String(r.name),
  tier: r.tier == null ? null : Number(r.tier),
  archived: r.archived_at != null,
  hacks: String(r.hacks ?? ""),
}));
client.close();

const keyOf = (stage: string, name: string) => looseKey(`${stage} - ${name}`);
const hackSet = (h: string) => new Set(h.split("/").map((x) => looseKey(x)).filter(Boolean));
const label = (s: { stage: string; name: string }) => `${s.stage} - ${s.name}`;

// Group the sheet by star; the same stage/name in different hacks are different stars.
const groups = new Map<string, SheetRow[]>();
const sheetDuplicates: string[] = [];
for (const s of sheet) {
  const group = groups.get(keyOf(s.stage, s.name)) ?? [];
  if (group.some((g) => looseKey(g.hack) === looseKey(s.hack))) {
    sheetDuplicates.push(`#${s.rank} ${label(s)} [${s.hack}]`);
    continue;
  }
  group.push(s);
  groups.set(keyOf(s.stage, s.name), group);
}

const matched = new Set<SheetRow>();
const spellingDiffers: string[] = [];
const tierDiffers: string[] = [];
const notInSheet: string[] = [];
for (const d of dbStars) {
  const group = groups.get(keyOf(d.stage, d.name)) ?? [];
  const dbHacks = hackSet(d.hacks);
  const free = group.filter((g) => !matched.has(g));
  const hit = free.find((g) => dbHacks.has(looseKey(g.hack))) ?? (group.length === 1 ? free[0] : undefined);
  if (!hit) {
    notInSheet.push(`t${d.tier} ${label(d)} [${d.hacks}]${d.archived ? " (archived)" : ""}`);
    continue;
  }
  matched.add(hit);
  if (label(hit).toLowerCase() !== label(d).toLowerCase()) spellingDiffers.push(`sheet \`${label(hit)}\`, site \`${label(d)}\``);
  // The sheet rates on the old decimal scale; compare after converting it.
  if (hit.rating != null && d.tier != null && siteTier(hit.rating) !== d.tier) {
    tierDiffers.push(`${label(d)}: site ${d.tier}, sheet ${hit.rating} (tier ${siteTier(hit.rating)})`);
  }
}

const fresh = sheet.filter((s) => !matched.has(s) && groups.get(keyOf(s.stage, s.name))!.includes(s));
// Names close to a star already on the site: usually a different star of the same level, but a typo shows up here too.
const nearMisses = fresh.flatMap((s) => {
  const k = keyOf(s.stage, s.name);
  let best: { d: (typeof dbStars)[number]; score: number } | undefined;
  for (const d of dbStars) {
    const score = similarity(k, keyOf(d.stage, d.name));
    if (score < 1 && (!best || score > best.score)) best = { d, score };
  }
  return best && best.score >= 0.85
    ? [`#${s.rank} \`${label(s)}\` [${s.hack}] vs site t${best.d.tier} \`${label(best.d)}\` [${best.d.hacks}] (${Math.round(best.score * 100)}%)`]
    : [];
});

// Same columns as "top 120-360.txt": stage, star, course, star number, hack, tier.
writeFileSync(
  SHEET_NEW_FILE,
  fresh.map((s) => [s.stage, s.name, s.course, s.starNo, s.hack, s.rating?.toFixed(2) ?? ""].join("\t")).join("\n") + "\n",
);

const list = (title: string, help: string, lines: string[]) =>
  `## ${title} (${lines.length})\n\n${help}\n\n${lines.length ? lines.map((l) => `- ${l}`).join("\n") : "_None._"}\n`;
const report = [
  `# Sheet report`,
  ``,
  `Generated ${new Date().toISOString()}. Database: ${env.TURSO_DATABASE_URL.startsWith("file:") ? env.TURSO_DATABASE_URL : "remote (Turso)"}.`,
  ``,
  `- ${sheet.length} stars in the sheet, ${dbStars.length} on the site`,
  `- **${fresh.length} new stars** written to \`data/sheet-new.tsv\``,
  `- ${matched.size} sheet stars are already on the site (left alone)`,
  ``,
  `Next: \`npm run import:scrape\` (finds their clears on the archive), then \`npm run import:extend\`.`,
  ``,
  list("New stars", "In sheet order, with the sheet's rating (old scale) and the tier it becomes.", fresh.map((s) => `#${s.rank} ${label(s)} [${s.hack}] ${s.rating ?? "?"} → tier ${siteTier(s.rating)}`)),
  list("Close to a star already on the site", "Added as new stars. If one is really the same star spelled differently, remove it from sheet-new.tsv.", nearMisses),
  list("Spelled differently on the site", "Treated as the same star.", spellingDiffers),
  list("Listed twice in the sheet", "Same stage, star and hack. Only the first is used.", sheetDuplicates),
  list("On the site but not in the sheet", "Left as they are.", notInSheet),
  list("Tier differs from the sheet's rating", "Not changed. Edit them on the site if the sheet is right.", tierDiffers),
].join("\n");
writeFileSync(REPORT, report);
console.log(report.split("\n## ")[0]);
console.log("Full list in data/sheet-report.md");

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
import { writeFileSync } from "node:fs";
import { tierLabel } from "@kaizo/shared";
import { dataPath, looseKey, matchSheet, readSheet, sheetRows, similarity, siteTier } from "./common";
import { scriptEnv } from "../guard";

export const SHEET_NEW_FILE = dataPath("sheet-new.tsv");
const REPORT = dataPath("sheet-report.md");

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

const sheet = sheetRows(await readSheet(arg("gid"), arg("file")));

const env = scriptEnv();
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const dbStars = (
  await client.execute(
    `select s.stage, s.name, s.tier, s.archived_at, group_concat(h.abbreviation, '/') as hacks
     from stars s left join star_hacks sh on sh.star_id = s.id left join hacks h on h.id = sh.hack_id group by s.id`,
  )
).rows.map((r) => ({
  stage: String(r.stage),
  name: String(r.name),
  tier: Number(r.tier),
  archived: r.archived_at != null,
  hacks: String(r.hacks ?? ""),
}));
client.close();

const keyOf = (stage: string, name: string) => looseKey(`${stage} - ${name}`);
const label = (s: { stage: string; name: string }) => `${s.stage} - ${s.name}`;

const { pairs, unused: fresh, duplicates } = matchSheet(sheet, dbStars);
const sheetDuplicates = duplicates.map((s) => `#${s.rank} ${label(s)} [${s.hack}]`);
const spellingDiffers: string[] = [];
const tierDiffers: string[] = [];
const notInSheet: string[] = [];
for (const d of dbStars) {
  const hit = pairs.get(d);
  if (!hit) {
    notInSheet.push(`${tierLabel(d.tier)} ${label(d)} [${d.hacks}]${d.archived ? " (archived)" : ""}`);
    continue;
  }
  if (label(hit).toLowerCase() !== label(d).toLowerCase()) spellingDiffers.push(`sheet \`${label(hit)}\`, site \`${label(d)}\``);
  // The sheet rates on its decimal scale; compare after converting it to a third.
  if (hit.rating != null && siteTier(hit.rating) !== d.tier) {
    tierDiffers.push(`${label(d)}: site ${tierLabel(d.tier)}, sheet ${hit.rating} (${tierLabel(siteTier(hit.rating))})`);
  }
}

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
  `- ${pairs.size} sheet stars are already on the site (left alone)`,
  ``,
  `Next: \`npm run import:scrape\` (finds their clears on the archive), then \`npm run import:extend\`.`,
  ``,
  list("New stars", "In sheet order, with the sheet's rating and the third it becomes.", fresh.map((s) => `#${s.rank} ${label(s)} [${s.hack}] ${s.rating ?? "?"} → ${tierLabel(siteTier(s.rating))}`)),
  list("Close to a star already on the site", "Added as new stars. If one is really the same star spelled differently, remove it from sheet-new.tsv.", nearMisses),
  list("Spelled differently on the site", "Treated as the same star.", spellingDiffers),
  list("Listed twice in the sheet", "Same stage, star and hack. Only the first is used.", sheetDuplicates),
  list("On the site but not in the sheet", "Left as they are.", notInSheet),
  list("Tier differs from the sheet's rating", "Not changed. Edit them on the site if the sheet is right.", tierDiffers),
].join("\n");
writeFileSync(REPORT, report);
console.log(report.split("\n## ")[0]);
console.log("Full list in data/sheet-report.md");

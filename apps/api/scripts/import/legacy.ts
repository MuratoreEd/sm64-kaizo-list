// Puts every star back on the Google Sheet's tiers, in thirds. Each star the sheet's sorted tab rates
// gets that rating as its legacy tier (stars.legacy_tier, shown in the optional "Legacy" column) and is
// re-binned from it into the low, mid or high third of its whole tier (tierFromRating: 5.5–5.83 is
// Low 6, 5.84–6.16 Mid 6, 6.17–6.49 High 6). Then tier votes that carry enough weight move their stars
// again, as they would after any vote. Stars the sheet doesn't rate keep the tier they have.
//
//   npm run import:legacy                    dry run: writes data/legacy-report.md, changes nothing
//   npm run import:legacy -- --apply         write it to local.db
//   npm run import:legacy -- --apply --live --yes   write it to the live database (apps/api/.env)
//   --gid=123 / --file=x.csv                 another tab, or a CSV you downloaded (as import:sheet)
//
// Re-running it puts every rated star back on the sheet's tier: mod edits to those tiers are lost, and
// stars moved by votes stay moved only if their votes still weigh enough.
import { createClient } from "@libsql/client";
import { tierFromRating, tierLabel } from "@kaizo/shared";
import { eq } from "drizzle-orm";
import { writeFileSync } from "node:fs";
import { clearCache } from "../../src/cache";
import { createDb } from "../../src/db/client";
import { stars, tierVotes } from "../../src/db/schema";
import { applyConsensus } from "../../src/votes";
import { requireConfirmationForRemote, scriptEnv } from "../guard";
import { dataPath, matchSheet, readSheet, sheetRows } from "./common";

const REPORT = dataPath("legacy-report.md");
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const apply = process.argv.includes("--apply");

const sheet = sheetRows(await readSheet(arg("gid"), arg("file")));

const env = scriptEnv();
if (apply) requireConfirmationForRemote(env.TURSO_DATABASE_URL, "re-bin every star's tier on");
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const db = createDb(client);

const site = (
  await client.execute(
    `select s.id, s.stage, s.name, s.tier, s.legacy_tier, s.tier_locked, s.archived_at,
            group_concat(h.abbreviation, '/') as hacks,
            (select count(*) from records r join players p on p.id = r.player_id
              where r.star_id = s.id and r.status = 'approved' and p.banned_at is null) as clears
     from stars s left join star_hacks sh on sh.star_id = s.id left join hacks h on h.id = sh.hack_id group by s.id`,
  )
).rows.map((r) => ({
  id: Number(r.id),
  stage: String(r.stage),
  name: String(r.name),
  tier: Number(r.tier),
  locked: Number(r.tier_locked) === 1,
  archived: r.archived_at != null,
  hacks: String(r.hacks ?? ""),
  clears: Number(r.clears),
}));

const label = (s: { stage: string; name: string }) => `${s.stage} - ${s.name}`;
const { pairs, unused, duplicates } = matchSheet(sheet, site);
const line = (s: (typeof site)[number]) => `${tierLabel(s.tier)} · ${label(s)} [${s.hacks || "no hack"}] · ${s.clears} clear${s.clears === 1 ? "" : "s"}`;

const rebin: { star: (typeof site)[number]; rating: number; to: number }[] = [];
const unrated: typeof site = [];
const missing: typeof site = [];
for (const s of site) {
  const row = pairs.get(s);
  if (!row) missing.push(s);
  else if (row.rating === null) unrated.push(s);
  else rebin.push({ star: s, rating: row.rating, to: tierFromRating(row.rating) });
}

const active = (xs: typeof site) => xs.filter((s) => !s.archived);
const moved = rebin.filter((r) => r.to !== r.star.tier);
const consensusMoves: string[] = [];

if (apply) {
  for (let i = 0; i < rebin.length; i += 200) {
    await client.batch(
      rebin.slice(i, i + 200).map((r) => ({ sql: "update stars set legacy_tier = ?, tier = ?, updated_at = CURRENT_TIMESTAMP where id = ?", args: [r.rating, r.to, r.star.id] })),
      "write",
    );
  }
  // Votes that weigh enough move their stars off the sheet's tier again.
  const voted = [...new Set((await db.select({ starId: tierVotes.starId }).from(tierVotes)).map((v) => v.starId))];
  const before = new Map(site.map((s) => [s.id, rebin.find((r) => r.star === s)?.to ?? s.tier]));
  await applyConsensus(db, voted, null);
  for (const id of voted) {
    const [row] = await db.select({ tier: stars.tier, stage: stars.stage, name: stars.name }).from(stars).where(eq(stars.id, id));
    if (row && row.tier !== before.get(id)) consensusMoves.push(`${label(row)}: sheet ${tierLabel(before.get(id)!)} → votes ${tierLabel(row.tier)}`);
  }
  await clearCache(db);
}

const list = (title: string, help: string, lines: string[]) =>
  `## ${title} (${lines.length})\n\n${help}\n\n${lines.length ? lines.map((l) => `- ${l}`).join("\n") : "_None._"}\n`;
const report = [
  `# Legacy tiers report`,
  ``,
  `Generated ${new Date().toISOString()}. Database: ${env.TURSO_DATABASE_URL.startsWith("file:") ? env.TURSO_DATABASE_URL : "remote (Turso)"}. ${apply ? "**Applied.**" : "Dry run: nothing changed (pass --apply)."}`,
  ``,
  `- ${sheet.length} rows in the sheet, ${site.length} stars on the site (${active(site).length} active)`,
  `- **${rebin.length} stars** get the sheet's rating as their legacy tier and are re-binned from it (${moved.length} change tier)`,
  `- **${active(missing).length + active(unrated).length} active stars have no sheet rating** and keep their tier`,
  ``,
  list("Active stars the sheet doesn't have", "No legacy tier. They keep the tier they had (converted from the half-tier scale).", active(missing).map(line)),
  list("Active stars the sheet lists without a rating", "No legacy tier. They keep the tier they had.", active(unrated).map(line)),
  list("Archived stars without a sheet rating", "For completeness; archived stars aren't on the list.", [...missing, ...unrated].filter((s) => s.archived).map(line)),
  list("Locked stars re-binned", "Their lock was set on the old scale; check them.", rebin.filter((r) => r.star.locked).map((r) => `${line(r.star)} → ${tierLabel(r.to)}`)),
  list("Moved again by tier votes", "Their counted votes weigh enough (VOTES.minWeight), so they sit at the votes' tier, not the sheet's.", consensusMoves),
  list("Sheet rows not on the site", "Not imported here; `npm run import:sheet` handles new stars.", unused.map((s) => `#${s.rank} ${label(s)} [${s.hack}] ${s.rating ?? "?"}`)),
  list("Listed twice in the sheet", "Same stage, star and hack. Only the first is used.", duplicates.map((s) => `#${s.rank} ${label(s)} [${s.hack}]`)),
  list("Tier changes", "Site tier (converted from the half-tier scale) → the sheet's rating, re-binned.", moved.map((r) => `${label(r.star)}: ${tierLabel(r.star.tier)} → ${r.rating} = ${tierLabel(r.to)}`)),
].join("\n");
writeFileSync(REPORT, report);
console.log(report.split("\n## ")[0]);
console.log("Full list in data/legacy-report.md");
client.close();

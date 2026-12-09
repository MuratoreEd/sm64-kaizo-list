// Gives stars with no clears the victors the Google Sheet credits them with. Each rating in the
// sheet's sorted list comes from someone who cleared the star, so every rater of a star nobody has
// a clear of on the site becomes an approved clear. Stars that already have clears aren't touched.
//
//   npm run import:raters                       dry run: writes data/raters-report.md, changes nothing
//   npm run import:raters -- --apply            add the clears
//   npm run import:raters -- --new-players      also create players for raters the site doesn't know
//   --gid=123 / --file=x.csv                    another tab, or a CSV you downloaded (as import:sheet)
//
// Uses TURSO_DATABASE_URL like the other scripts. To work on local.db while .env names the live
// database, set it in the shell: TURSO_DATABASE_URL=file:local.db npm run import:raters -- --apply.
// Writing to a database that isn't a local file also needs --live.
import { createClient, type InStatement } from "@libsql/client";
import { writeFileSync } from "node:fs";
import { loadEnv } from "../../src/load-env";
import { clean, dataPath, looseKey, readSheet, slugify } from "./common";

const REPORT = dataPath("raters-report.md");
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name: string) => process.argv.includes(`--${name}`);
const apply = flag("apply");
const newPlayers = flag("new-players");

/**
 * Sheet rater names whose site player isn't found by name: the sheet's header squeezes names into
 * columns (and adds emoticons). Keys are the sheet name as looseKey; values the site player's
 * display name.
 */
const RATER_PLAYERS: Record<string, string> = {
  [looseKey("Akuro :O")]: "アクロさん(Akuro)",
  [looseKey("Groink_Xyghost")]: "Groink",
  [looseKey("Irfan")]: "Irfanziaulla",
  [looseKey("Rhymew-555 :D")]: "りみゅー(Rhymew555)",
  [looseKey("Sir >:D")]: "SirNoCancel",
  [looseKey("Winter :o)")]: "Winter",
};
/** Columns that aren't a person (the sheet's blank column for adding a new rater). */
const NOT_RATERS = new Set([looseKey("New User")]);

// ---------- the sheet ----------

const rows = await readSheet(arg("gid"), arg("file"));
const headerAt = rows.findIndex((r) => r[0]?.trim() === "Rank" && /level/i.test(r[2] ?? ""));
if (headerAt < 0) throw new Error('No "Rank, , Level name, Star name, …" header row found in the sheet.');
const FIRST_RATER = 10;
// A rater's name is spread down the rows above the data (one word per row), in their column.
const raterNames = new Map<number, string>();
for (let col = FIRST_RATER; col < rows[headerAt]!.length; col++) {
  const parts = rows.slice(1, headerAt + 1).map((r) => clean(r[col] ?? "")).filter(Boolean);
  const name = parts.reduce((acc, p) => (!acc ? p : acc.endsWith("-") || p.startsWith("_") ? acc + p : `${acc} ${p}`), "");
  if (name && !NOT_RATERS.has(looseKey(name))) raterNames.set(col, name);
}
interface SheetStar {
  stage: string;
  name: string;
  hack: string;
  raters: string[];
}
const sheet: SheetStar[] = rows
  .slice(headerAt + 1)
  .map((r) => ({
    stage: clean(r[2] ?? ""),
    name: clean(r[3] ?? ""),
    hack: clean(r[6] ?? ""),
    raters: [...raterNames].filter(([col]) => Number.isFinite(Number.parseFloat(r[col] ?? ""))).map(([, n]) => n),
  }))
  .filter((s) => s.stage && s.name && s.stage !== "-");
const keyOf = (stage: string, name: string) => looseKey(`${stage} - ${name}`);
const bySheetKey = new Map<string, SheetStar[]>();
for (const s of sheet) bySheetKey.set(keyOf(s.stage, s.name), [...(bySheetKey.get(keyOf(s.stage, s.name)) ?? []), s]);

// ---------- the site ----------

const env = loadEnv();
const isLocal = env.TURSO_DATABASE_URL.startsWith("file:");
if (apply && !isLocal && !flag("live")) {
  console.error(`${env.TURSO_DATABASE_URL} is the live database. Add --live to write to it, or set TURSO_DATABASE_URL=file:local.db.`);
  process.exit(1);
}
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const zero = (
  await client.execute(
    `select s.id, s.stage, s.name, s.tier, group_concat(h.abbreviation, '/') as hacks
     from stars s left join star_hacks sh on sh.star_id = s.id left join hacks h on h.id = sh.hack_id
     where s.archived_at is null and not exists (select 1 from records r where r.star_id = s.id and r.status = 'approved')
     group by s.id order by s.tier desc, s.stage, s.name`,
  )
).rows.map((r) => ({ id: Number(r.id), stage: String(r.stage), name: String(r.name), tier: Number(r.tier), hacks: String(r.hacks ?? "") }));
const players = (await client.execute("select id, slug, display_name from players")).rows.map((r) => ({
  id: Number(r.id),
  slug: String(r.slug),
  name: String(r.display_name),
}));
const aliases = (await client.execute("select player_id, alias from player_aliases")).rows;
const playerByKey = new Map<string, number>();
for (const a of aliases) playerByKey.set(looseKey(String(a.alias)), Number(a.player_id));
for (const p of players) playerByKey.set(looseKey(p.name), p.id); // a display name beats an alias
const playerName = new Map(players.map((p) => [p.id, p.name]));
const resolve = (rater: string) => {
  const key = looseKey(rater);
  const known = RATER_PLAYERS[key];
  return known !== undefined ? playerByKey.get(looseKey(known)) : playerByKey.get(key);
};

// ---------- match ----------

const label = (s: { stage: string; name: string }) => `${s.stage} - ${s.name}`;
const additions: { starId: number; star: string; tier: number; raters: { name: string; playerId: number | null }[] }[] = [];
const notInSheet: string[] = [];
const noRaters: string[] = [];
for (const star of zero) {
  const group = bySheetKey.get(keyOf(star.stage, star.name)) ?? [];
  const hacks = new Set(star.hacks.split("/").map(looseKey).filter(Boolean));
  const row = group.find((g) => hacks.has(looseKey(g.hack))) ?? (group.length === 1 ? group[0] : undefined);
  const what = `t${star.tier} ${label(star)} [${star.hacks}]`;
  if (!row) notInSheet.push(what);
  else if (!row.raters.length) noRaters.push(what);
  else additions.push({ starId: star.id, star: what, tier: star.tier, raters: row.raters.map((n) => ({ name: n, playerId: resolve(n) ?? null })) });
}
const unknownRaters = new Map<string, number>();
for (const a of additions) for (const r of a.raters) if (r.playerId === null) unknownRaters.set(r.name, (unknownRaters.get(r.name) ?? 0) + 1);
// Stars that would still have nobody if unknown raters are skipped.
const stillEmpty = additions.filter((a) => a.raters.every((r) => r.playerId === null));

// ---------- write ----------

let added = 0;
if (apply) {
  const stmts: InStatement[] = [];
  if (newPlayers) {
    const taken = new Set(players.map((p) => p.slug));
    let next = Math.max(0, ...players.map((p) => p.id)) + 1;
    for (const name of unknownRaters.keys()) {
      let slug = slugify(name) || "player";
      for (let n = 2; taken.has(slug); n++) slug = `${slugify(name) || "player"}-${n}`;
      taken.add(slug);
      const id = next++;
      stmts.push({ sql: "insert into players (id, slug, display_name) values (?, ?, ?)", args: [id, slug, name] });
      playerByKey.set(looseKey(name), id);
      for (const a of additions) for (const r of a.raters) if (r.name === name) r.playerId = id;
    }
  }
  for (const a of additions) {
    const ids = new Set(a.raters.map((r) => r.playerId).filter((id): id is number => id !== null));
    for (const playerId of ids) {
      stmts.push({ sql: "insert into records (star_id, player_id, status) values (?, ?, 'approved')", args: [a.starId, playerId] });
      added++;
    }
  }
  // Stored results (list, leaderboard) were built from the old clears.
  stmts.push("delete from computed_cache where key != '__epoch'");
  stmts.push("update computed_cache set epoch = epoch + 1 where key = '__epoch'");
  await client.batch(stmts, "write");
}
client.close();

const list = (title: string, note: string, items: string[]) =>
  `## ${title} (${items.length})\n\n${note}\n\n${items.length ? items.map((i) => `- ${i}`).join("\n") : "_None._"}\n`;
writeFileSync(
  REPORT,
  [
    `# Victors from the sheet's ratings\n\n${zero.length} stars on the site have no clears. ${additions.length} of them have raters in the sheet.\n`,
    list(
      "Clears to add",
      "Each star's raters in the sheet, as the site players they become. _(new)_: no such player on the site.",
      additions.map((a) => `${a.star}: ${a.raters.map((r) => (r.playerId === null ? `${r.name} _(new)_` : playerName.get(r.playerId) ?? r.name)).join(", ")}`),
    ),
    list(
      "Raters the site has no player for",
      "Skipped unless run with --new-players (which creates them). Number of stars each would clear.",
      [...unknownRaters].map(([n, c]) => `${n}: ${c}`),
    ),
    list("Stars only those raters rated", "Still without clears unless --new-players.", stillEmpty.map((a) => a.star)),
    list("Not found in the sheet", "No sheet row with this stage, star and hack.", notInSheet),
    list("In the sheet without ratings", "", noRaters),
  ].join("\n"),
);
console.log(
  `${zero.length} stars with no clears: ${additions.length} have raters in the sheet, ${notInSheet.length} aren't in it, ${noRaters.length} have no ratings.`,
);
console.log(`Raters with no player: ${[...unknownRaters.keys()].join(", ") || "none"}${unknownRaters.size && !newPlayers ? " (skipped; --new-players creates them)" : ""}.`);
console.log(apply ? `Added ${added} clears.` : "Dry run: nothing changed. Add --apply to write.");
console.log(`Report: ${REPORT}`);

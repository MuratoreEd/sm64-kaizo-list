// Adds stars from data/import.json that aren't in the database yet (e.g. the extended list, #121+),
// with their clears. Unlike load.ts it never deletes or changes anything already there, so it is
// safe to run on the live site after people have signed up and mods have made edits.
//
//   npm run import:extend                      preview only (writes data/extend-report.md)
//   npm run import:extend -- --apply           do it (local file)
//   npm run import:extend -- --apply --yes     do it on a remote (Turso) database
//
// Players are matched to existing ones by name or old name (case-insensitive); anyone not found
// is created. Check the "new players" list in the report for people who are already on the
// list under another name, and merge them on the site afterwards.
import { createClient } from "@libsql/client";
import { readFileSync, writeFileSync } from "node:fs";
import { clearCache } from "../../src/cache";
import { createDb } from "../../src/db/client";
import { auditLog, hacks, playerAliases, players, records, starHacks, stars } from "../../src/db/schema";
import { loadEnv } from "../../src/load-env";
import { eq } from "drizzle-orm";
import { renumber } from "../../src/routes/mod/common";
import { slugify } from "../../src/slug";
import { requireConfirmationForRemote } from "../guard";
import { IMPORT_FILE, dataPath, looseKey, type ImportFile } from "./common";

const APPLY = process.argv.includes("--apply");
const env = loadEnv();
if (APPLY) requireConfirmationForRemote(env.TURSO_DATABASE_URL, "add stars to");

const data = JSON.parse(readFileSync(IMPORT_FILE, "utf8")) as ImportFile;
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const db = createDb(client);

const starKey = (stage: string, name: string) => looseKey(`${stage} - ${name}`);

/** Unique-slug maker seeded with the slugs already in a table. */
function slugger(taken: Iterable<string>, fallback: string) {
  const used = new Set(taken);
  return (text: string) => {
    const base = slugify(text) || fallback;
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  };
}

async function chunked<T>(rows: T[], fn: (chunk: T[]) => Promise<unknown>, size = 100) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

try {
  const [dbStars, dbPlayers, dbAliases, dbHacks] = await Promise.all([
    db.select({ id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, sourceUrl: stars.sourceUrl }).from(stars),
    db.select({ id: players.id, slug: players.slug, displayName: players.displayName }).from(players),
    db.select().from(playerAliases),
    db.select({ id: hacks.id, abbreviation: hacks.abbreviation }).from(hacks),
  ]);

  // A star is already there if one with its stage and name is (ignoring case and punctuation). When
  // import.json has several stars with that stage and name (one per hack), the hacks must match too.
  // A star whose archive page another star already uses is there too: it was renamed on the site.
  const usedPages = new Set(dbStars.flatMap((s) => (s.sourceUrl ? [s.sourceUrl] : [])));
  const dbStarHacks = new Map<number, Set<string>>();
  for (const sh of await db.select({ starId: starHacks.starId, abbreviation: hacks.abbreviation }).from(starHacks).innerJoin(hacks, eq(hacks.id, starHacks.hackId))) {
    const set = dbStarHacks.get(sh.starId) ?? new Set();
    set.add(sh.abbreviation.toLowerCase());
    dbStarHacks.set(sh.starId, set);
  }
  const dbByKey = new Map<string, number[]>();
  for (const s of dbStars) dbByKey.set(starKey(s.stage, s.name), [...(dbByKey.get(starKey(s.stage, s.name)) ?? []), s.id]);
  const importCount = new Map<string, number>();
  for (const s of data.stars) importCount.set(starKey(s.stage, s.name), (importCount.get(starKey(s.stage, s.name)) ?? 0) + 1);
  const exists = (s: ImportFile["stars"][number]) => {
    if (s.sourceUrl && usedPages.has(s.sourceUrl)) return true;
    const ids = dbByKey.get(starKey(s.stage, s.name)) ?? [];
    if (importCount.get(starKey(s.stage, s.name))! <= 1) return ids.length > 0;
    return ids.some((id) => s.hacks.some((h) => dbStarHacks.get(id)?.has(h.toLowerCase())));
  };
  const newStars = data.stars.filter((s) => !exists(s));

  // Name/alias → existing player id.
  const playerByName = new Map<string, number>();
  for (const p of dbPlayers) playerByName.set(p.displayName.toLowerCase(), p.id);
  for (const a of dbAliases) if (!playerByName.has(a.alias.toLowerCase())) playerByName.set(a.alias.toLowerCase(), a.playerId);
  const importAliases = new Map(data.players.map((p) => [p.name, p.aliases]));
  const resolve = (name: string): number | undefined =>
    playerByName.get(name.toLowerCase()) ?? (importAliases.get(name) ?? []).map((a) => playerByName.get(a.toLowerCase())).find(Boolean);

  const usedNames = [...new Set(newStars.flatMap((s) => s.completions.map((c) => c.player)))];
  const matched = usedNames.filter((n) => resolve(n) !== undefined);
  const created = usedNames.filter((n) => resolve(n) === undefined).sort((a, b) => a.localeCompare(b));
  const clearCount = newStars.reduce((n, s) => n + s.completions.length, 0);
  const hackNames = new Map(data.hacks.map((h) => [h.abbreviation, h.name]));
  const knownHacks = new Set(dbHacks.map((h) => h.abbreviation));
  const newHacks = [...new Set(newStars.flatMap((s) => s.hacks))].filter((h) => !knownHacks.has(h)).sort();

  const report = [
    `# Extend report`,
    ``,
    `Database: ${env.TURSO_DATABASE_URL.startsWith("file:") ? env.TURSO_DATABASE_URL : "remote (Turso)"}. ${APPLY ? "**Applied.**" : "Preview only: nothing was written. Re-run with `--apply` to add these."}`,
    ``,
    `- ${newStars.length} new stars (${data.stars.length - newStars.length} in import.json are already in the database and were left alone)`,
    `- ${clearCount} clears`,
    `- ${matched.length} existing players get clears; ${created.length} new players`,
    `- ${newHacks.length} new hacks: ${newHacks.join(", ") || "none"}`,
    ``,
    `## New stars (${newStars.length})`,
    ``,
    ...newStars.map((s) => `- #${s.position} ${s.stage} - ${s.name} [${s.hacks.join("/")}] tier ${s.tier ?? "?"}: ${s.completions.length} clears`),
    ``,
    `## New players (${created.length})`,
    ``,
    `Not found by name or old name. If any of these are already on the list under another name, merge them on the site afterwards.`,
    ``,
    ...created.map((n) => `- ${n}`),
    ``,
  ].join("\n");
  writeFileSync(dataPath("extend-report.md"), report);
  console.log(report.split("\n## ")[0]);

  if (!APPLY) {
    console.log("Full list in data/extend-report.md");
  } else if (newStars.length) {
    await db.transaction(async (tx) => {
      // Hacks
      if (newHacks.length) {
        await tx.insert(hacks).values(newHacks.map((abbreviation) => ({ abbreviation, name: hackNames.get(abbreviation) ?? null })));
      }
      const hackId = new Map((await tx.select({ id: hacks.id, abbreviation: hacks.abbreviation }).from(hacks)).map((h) => [h.abbreviation, h.id]));

      // Stars. sort_key keeps the file's order among equal tiers; positions are recomputed below.
      const starSlug = slugger(dbStars.map((s) => s.slug), "star");
      // Keyed by the import entry, not stage/name: two new stars can share those (different hacks).
      const slugOf = new Map(newStars.map((s) => [s, starSlug(`${s.stage} ${s.name}`)]));
      const idBySlug = new Map<string, number>();
      await chunked(newStars, async (chunk) => {
        const rows = await tx
          .insert(stars)
          .values(
            chunk.map((s) => ({
              slug: slugOf.get(s)!,
              stage: s.stage,
              name: s.name,
              tier: s.tier,
              position: s.position,
              sortKey: s.position,
              description: s.description,
              sourceUrl: s.sourceUrl,
            })),
          )
          .returning({ id: stars.id, slug: stars.slug });
        for (const r of rows) idBySlug.set(r.slug, r.id);
      });
      const starId = (s: (typeof newStars)[number]) => idBySlug.get(slugOf.get(s)!)!;
      const links = newStars.flatMap((s) => s.hacks.map((h) => ({ starId: starId(s), hackId: hackId.get(h)! })));
      await chunked(links, (chunk) => tx.insert(starHacks).values(chunk));

      // Players
      const playerSlug = slugger(dbPlayers.map((p) => p.slug), "player");
      const playerId = new Map<string, number>(matched.map((n) => [n, resolve(n)!]));
      await chunked(created, async (chunk) => {
        const rows = await tx
          .insert(players)
          .values(chunk.map((name) => ({ displayName: name, slug: playerSlug(name) })))
          .returning({ id: players.id, displayName: players.displayName });
        for (const r of rows) playerId.set(r.displayName, r.id);
      });
      // Old spellings as aliases, so search finds them (skipping ones some player already has).
      const aliasRows = usedNames.flatMap((n) =>
        (importAliases.get(n) ?? [])
          .filter((a) => !playerByName.has(a.toLowerCase()) && a.toLowerCase() !== n.toLowerCase())
          .map((alias) => ({ playerId: playerId.get(n)!, alias })),
      );
      await chunked(aliasRows, (chunk) => tx.insert(playerAliases).values(chunk).onConflictDoNothing());

      // Clears
      const recordRows = newStars.flatMap((s) =>
        s.completions.map((c, i) => ({
          starId: starId(s),
          playerId: playerId.get(c.player)!,
          videoUrl: c.videoUrl,
          completionOrder: i + 1,
          status: "approved" as const,
        })),
      );
      await chunked(recordRows, (chunk) => tx.insert(records).values(chunk));

      await renumber(tx);
      await tx.insert(auditLog).values({
        userId: null,
        action: "import.extend",
        entityType: "star",
        entityId: null,
        after: JSON.stringify({ stars: newStars.length, clears: recordRows.length, newPlayers: created.length, newHacks }),
      });
    });
    await clearCache(db);
    console.log(`Added ${newStars.length} stars and ${clearCount} clears.`);
  }
} finally {
  client.close();
}

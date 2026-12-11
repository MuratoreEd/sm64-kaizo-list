// Loads data/import.json into the database, REPLACING all list data (hacks, stars, players, records).
// Uses local.db; the live database (apps/api/.env) needs --live --yes.
//
// This is for the initial import only. Once people log in and submit records on the new site,
// re-running it would wipe their data — it will need to become an upsert before then.
import { createClient } from "@libsql/client";
import { readFileSync } from "node:fs";
import { clearCache } from "../../src/cache";
import { createDb } from "../../src/db/client";
import { isNotNull } from "drizzle-orm";
import { claimRequests, hacks, playerAliases, players, records, starHacks, stars, users } from "../../src/db/schema";
import { requireConfirmationForRemote, scriptEnv } from "../guard";
import { IMPORT_FILE, siteTier, slugify, type ImportFile } from "./common";

const env = scriptEnv();
requireConfirmationForRemote(env.TURSO_DATABASE_URL, "replace all list data in");

const data = JSON.parse(readFileSync(IMPORT_FILE, "utf8")) as ImportFile;
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const db = createDb(client);

/** Makes slugs unique by appending -2, -3, … */
function uniqueSlugger(fallback: string) {
  const used = new Set<string>();
  return (text: string) => {
    const base = slugify(text) || fallback;
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  };
}

/** Inserts in chunks to keep each statement well under SQLite's variable limit. */
async function insertChunked<T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>, size = 100) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

try {
  // Players are recreated with new ids, which would silently unlink claimed accounts and drop claims.
  const [linked, claims] = await Promise.all([
    db.$count(users, isNotNull(users.playerId)),
    db.$count(claimRequests),
  ]);
  if ((linked > 0 || claims > 0) && !process.argv.includes("--force")) {
    throw new Error(
      `${linked} account(s) are linked to players and ${claims} claim request(s) exist. ` +
        `Re-importing would unlink them all. Edit the list on the site instead, or pass --force to wipe anyway.`,
    );
  }

  await db.transaction(async (tx) => {
    for (const t of [records, playerAliases, starHacks, stars, players, hacks]) await tx.delete(t);

    const hackRows = await tx.insert(hacks).values(data.hacks).returning();
    const hackId = new Map(hackRows.map((h) => [h.abbreviation, h.id]));

    const starSlug = uniqueSlugger("star");
    const starRows = await tx
      .insert(stars)
      .values(
        data.stars.map((s) => ({
          slug: starSlug(`${s.stage} ${s.name}`),
          stage: s.stage,
          name: s.name,
          tier: siteTier(s.tier),
          legacyTier: s.tier,
          description: s.description,
          sourceUrl: s.sourceUrl,
        })),
      )
      .returning({ id: stars.id });
    // Rows come back in insert order, so the import file's positions key them.
    const starId = new Map(starRows.map((s, i) => [data.stars[i]!.position, s.id]));

    await tx
      .insert(starHacks)
      .values(data.stars.flatMap((s) => s.hacks.map((h) => ({ starId: starId.get(s.position)!, hackId: hackId.get(h)! }))));

    const playerSlug = uniqueSlugger("player");
    const playerRows: { id: number; displayName: string }[] = [];
    await insertChunked(data.players, async (chunk) => {
      playerRows.push(
        ...(await tx
          .insert(players)
          .values(chunk.map((p) => ({ displayName: p.name, slug: playerSlug(p.name) })))
          .returning({ id: players.id, displayName: players.displayName })),
      );
    });
    const playerId = new Map(playerRows.map((p) => [p.displayName, p.id]));

    const aliasRows = data.players.flatMap((p) => p.aliases.map((alias) => ({ playerId: playerId.get(p.name)!, alias })));
    await insertChunked(aliasRows, (chunk) => tx.insert(playerAliases).values(chunk));

    const recordRows = data.stars.flatMap((s) =>
      s.completions.map((c, i) => {
        const pid = playerId.get(c.player);
        if (!pid) throw new Error(`Unknown player "${c.player}" on #${s.position}`);
        return {
          starId: starId.get(s.position)!,
          playerId: pid,
          videoUrl: c.videoUrl,
          completionOrder: i + 1,
          status: "approved" as const,
        };
      }),
    );
    await insertChunked(recordRows, (chunk) => tx.insert(records).values(chunk));

    console.log(
      `Loaded ${starRows.length} stars, ${playerRows.length} players, ${recordRows.length} completions, ` +
        `${hackRows.length} hacks into ${env.TURSO_DATABASE_URL}`,
    );
  });
  await clearCache(db);
} finally {
  client.close();
}

// Fills a LOCAL database with a small FAKE dataset for development without network access (local.db
// unless --live --yes, which you should never want).
// Real data comes from `npm run import:scrape` + `npm run import:load`.
import { createClient } from "@libsql/client";
import { clearCache } from "../src/cache";
import { createDb } from "../src/db/client";
import { hacks, playerAliases, players, records, starHacks, stars } from "../src/db/schema";
import { requireConfirmationForRemote, scriptEnv } from "./guard";

const env = scriptEnv();
requireConfirmationForRemote(env.TURSO_DATABASE_URL, "seed (and wipe)");
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const db = createDb(client);

try {
  for (const t of [records, playerAliases, starHacks, players, stars, hacks]) await db.delete(t);

  const [hackA, hackB] = await db
    .insert(hacks)
    .values([
      { abbreviation: "EX1", name: "Example Hack One" },
      { abbreviation: "EX2", name: "Example Hack Two" },
    ])
    .returning();

  const starRows = await db
    .insert(stars)
    .values([1, 2, 3, 4].map((n) => ({ slug: `placeholder-star-${n}`, stage: `Placeholder Stage ${n}`, name: "Red Coins", tier: 20 - n * 3 })))
    .returning();
  await db.insert(starHacks).values(starRows.map((s, i) => ({ starId: s.id, hackId: (i % 2 ? hackB : hackA)!.id })));

  const playerRows = await db
    .insert(players)
    .values([
      { slug: "player-one", displayName: "PlayerOne" },
      { slug: "player-two", displayName: "PlayerTwo" },
    ])
    .returning();
  await db.insert(playerAliases).values({ playerId: playerRows[0]!.id, alias: "P1_OldName" });

  const s = (i: number) => starRows[i]!.id;
  const p = (i: number) => playerRows[i]!.id;
  await db.insert(records).values([
    { starId: s(0), playerId: p(0), status: "approved", completionOrder: 1 },
    { starId: s(1), playerId: p(0), status: "approved", completionOrder: 1 },
    { starId: s(1), playerId: p(1), status: "approved", completionOrder: 2 },
    { starId: s(2), playerId: p(1), status: "approved", completionOrder: 1 },
    { starId: s(3), playerId: p(1), status: "pending" },
  ]);

  await clearCache(db);
  console.log(`Seeded ${starRows.length} stars, ${playerRows.length} players into ${env.TURSO_DATABASE_URL}`);
} finally {
  client.close();
}

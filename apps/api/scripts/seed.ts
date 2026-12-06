// Fills the database with a small FAKE dataset for local development.
// The real data will come from a scraper of the current list site.
import { createClient } from "@libsql/client";
import { createDb } from "../src/db/client";
import { hacks, playerAliases, players, records, stars } from "../src/db/schema";
import { loadEnv } from "../src/load-env";

const env = loadEnv();
const db = createDb(createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN }));

await db.delete(records);
await db.delete(playerAliases);
await db.delete(players);
await db.delete(stars);
await db.delete(hacks);

const [hackA, hackB] = await db
  .insert(hacks)
  .values([
    { name: "Example Hack One", creators: "Creator A" },
    { name: "Example Hack Two", creators: "Creator B, Creator C" },
  ])
  .returning();

const starRows = await db
  .insert(stars)
  .values([
    { hackId: hackA!.id, slug: "placeholder-star-1", name: "Placeholder Star 1", position: 1, points: 300, description: "Hardest fake star." },
    { hackId: hackB!.id, slug: "placeholder-star-2", name: "Placeholder Star 2", position: 2, points: 250 },
    { hackId: hackA!.id, slug: "placeholder-star-3", name: "Placeholder Star 3", position: 3, points: 200 },
    { hackId: hackB!.id, slug: "placeholder-star-4", name: "Placeholder Star 4", position: 4, points: 150 },
  ])
  .returning();

const playerRows = await db
  .insert(players)
  .values([
    { slug: "player-one", displayName: "PlayerOne", country: "US" },
    { slug: "player-two", displayName: "PlayerTwo", country: "JP" },
    { slug: "player-three", displayName: "PlayerThree", country: "DE" },
  ])
  .returning();

await db.insert(playerAliases).values({ playerId: playerRows[0]!.id, alias: "P1_OldName" });

const s = (i: number) => starRows[i]!.id;
const p = (i: number) => playerRows[i]!.id;
await db.insert(records).values([
  { starId: s(0), playerId: p(0), status: "approved", achievedAt: "2025-03-01" },
  { starId: s(1), playerId: p(0), status: "approved", achievedAt: "2024-11-12" },
  { starId: s(1), playerId: p(1), status: "approved", achievedAt: "2025-01-20" },
  { starId: s(2), playerId: p(1), status: "approved", achievedAt: "2024-06-02" },
  { starId: s(2), playerId: p(2), status: "approved", achievedAt: "2024-08-30" },
  { starId: s(3), playerId: p(2), status: "pending" },
]);

console.log(`Seeded ${starRows.length} stars, ${playerRows.length} players into ${env.TURSO_DATABASE_URL}`);

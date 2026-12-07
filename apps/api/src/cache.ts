// Stored results of expensive reads. Turso bills by rows read, and the list or a leaderboard reads
// thousands of rows to build, while it only changes when someone edits something. So the finished
// JSON is kept in one row of `computed_cache` and served from there until the next write.
//
// Invalidation is an epoch counter (row `__epoch`): every write bumps it (app.ts does this after any
// POST/PUT/PATCH/DELETE, the import scripts after they change data), and an entry only counts if it
// was made under the current epoch. A read that was computing while a write landed can't store its
// now-outdated result, because the store only happens if the epoch hasn't moved.
//
// Keys include the build, so a deploy that changes the shape of a response never serves old JSON.
import { sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "./app";
import type { Db } from "./db/client";

const EPOCH = "__epoch";

/** Reads `key` from the cache, or computes it, stores it and returns it. Costs 2 rows on a hit. */
export async function cached<T>(c: Context<AppEnv>, key: string, compute: () => Promise<T>): Promise<T> {
  const db = c.var.db;
  const fullKey = `${c.env.BUILD_ID ?? "dev"}:${key}`;
  const rows = await db.all<{ key: string; value: string; epoch: number }>(
    sql`select key, value, epoch from computed_cache where key in (${EPOCH}, ${fullKey})`,
  );
  const epoch = rows.find((r) => r.key === EPOCH)?.epoch ?? 0;
  const hit = rows.find((r) => r.key === fullKey);
  if (hit && hit.epoch === epoch) return JSON.parse(hit.value) as T;

  const value = await compute();
  try {
    await db.run(sql`
      insert into computed_cache (key, value, epoch)
      select ${fullKey}, ${JSON.stringify(value)}, ${epoch}
      where coalesce((select epoch from computed_cache where key = ${EPOCH}), 0) = ${epoch}
      on conflict (key) do update set value = excluded.value, epoch = excluded.epoch`);
  } catch (err) {
    // Serving the answer matters more than storing it.
    console.error("cache store failed", err);
  }
  return value;
}

/** Throws away every stored result. Call after anything that changes list data. */
export async function clearCache(db: Db) {
  await db.batch([
    db.run(sql`insert into computed_cache (key, value, epoch) values (${EPOCH}, '', 1)
               on conflict (key) do update set epoch = epoch + 1`),
    db.run(sql`delete from computed_cache where key != ${EPOCH}`),
  ]);
}

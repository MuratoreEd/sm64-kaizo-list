// Stored results of expensive reads. Turso bills by rows read, and the list or a leaderboard reads
// thousands of rows to build, while it only changes when someone edits something. So the finished
// JSON is kept in one row of `computed_cache` and served from there until the next write.
//
// Invalidation is an epoch counter (row `__epoch`): every write bumps it (app.ts does this after any
// successful POST/PUT/PATCH/DELETE not marked listUnchanged(), the import scripts after they change
// data), and an entry only counts if it
// was made under the current epoch. A read that was computing while a write landed can't store its
// now-outdated result, because the store only happens if the epoch hasn't moved.
//
// Games have a counter of their own (row `__epoch:games`): a game write only throws away the stored
// games results, never the list, which is expensive to rebuild. A write to the list throws away both.
//
// Keys include the build, so a deploy that changes the shape of a response never serves old JSON.
import { sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "./app";
import type { Db } from "./db/client";

const EPOCH = "__epoch";
const GAMES_EPOCH = "__epoch:games";
/** Stored games results have keys starting with this, so they can be deleted on their own. */
const GAMES_PREFIX = "games|";

type Scope = "list" | "games";

/**
 * Rebuilds running in this instance, by key and epoch. Right after an edit every stored result is
 * gone, and each visitor arriving before the first rebuild finishes would otherwise start their own
 * (tens of thousands of rows each); they wait for the one in progress instead.
 */
const building = new Map<string, Promise<unknown>>();

/** How long to wait on someone else's rebuild before doing one ourselves (it may have stalled). */
const SHARED_WAIT_MS = 15_000;

/** Reads `key` from the cache, or computes it, stores it and returns it. Costs 2 rows on a hit. */
export async function cached<T>(c: Context<AppEnv>, key: string, compute: () => Promise<T>, scope: Scope = "list"): Promise<T> {
  const db = c.var.db;
  const epochKey = scope === "games" ? GAMES_EPOCH : EPOCH;
  const fullKey = `${scope === "games" ? GAMES_PREFIX : ""}${c.env.BUILD_ID ?? "dev"}:${key}`;
  const rows = await db.all<{ key: string; value: string; epoch: number }>(
    sql`select key, value, epoch from computed_cache where key in (${epochKey}, ${fullKey})`,
  );
  const epoch = rows.find((r) => r.key === epochKey)?.epoch ?? 0;
  const hit = rows.find((r) => r.key === fullKey);
  if (hit && hit.epoch === epoch) return JSON.parse(hit.value) as T;

  const flightKey = `${fullKey}@${epoch}`;
  const running = building.get(flightKey);
  if (running) {
    try {
      return (await withTimeout(running, SHARED_WAIT_MS)) as T;
    } catch {
      // That rebuild failed or stalled: do our own.
    }
  }

  const work = (async () => {
    const value = await compute();
    try {
      await db.run(sql`
        insert into computed_cache (key, value, epoch)
        select ${fullKey}, ${JSON.stringify(value)}, ${epoch}
        where coalesce((select epoch from computed_cache where key = ${epochKey}), 0) = ${epoch}
        on conflict (key) do update set value = excluded.value, epoch = excluded.epoch`);
    } catch (err) {
      // Serving the answer matters more than storing it.
      console.error("cache store failed", err);
    }
    return value;
  })();
  building.set(flightKey, work);
  // On Workers, keep the rebuild running even if this visitor leaves, since others may be waiting on it.
  try {
    c.executionCtx.waitUntil(work.catch(() => {}));
  } catch {
    // No execution context (Node): requests aren't cancelled there anyway.
  }
  try {
    return await work;
  } finally {
    if (building.get(flightKey) === work) building.delete(flightKey);
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Marks a write that can't change any stored result (a pending submission, a header picture, a
 * claim request…), so the app doesn't throw them all away after it. Anything not marked clears
 * the cache, so a new route can never leave stale results by mistake.
 */
export function listUnchanged(c: Context<AppEnv>) {
  c.set("keepCache", true);
}

/** Marks a write that only changes games (coins, event picks): the list and leaderboard stay stored. */
export function gamesChanged(c: Context<AppEnv>) {
  c.set("keepCache", "games");
}

/** Throws away every stored result, the games' too. Call after anything that changes list data. */
export async function clearCache(db: Db) {
  await db.batch([
    db.run(sql`insert into computed_cache (key, value, epoch) values (${EPOCH}, '', 1), (${GAMES_EPOCH}, '', 1)
               on conflict (key) do update set epoch = epoch + 1`),
    db.run(sql`delete from computed_cache where key not in (${EPOCH}, ${GAMES_EPOCH})`),
  ]);
}

/** Throws away the stored games results only. */
export async function clearGamesCache(db: Db) {
  await db.batch([
    db.run(sql`insert into computed_cache (key, value, epoch) values (${GAMES_EPOCH}, '', 1)
               on conflict (key) do update set epoch = epoch + 1`),
    // "}" is the character after "|".
    db.run(sql`delete from computed_cache where key >= ${GAMES_PREFIX} and key < 'games}'`),
  ]);
}

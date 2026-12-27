// Coins, season points and the daily and weekly stars, through the real API against a throwaway database.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { addDays, FEATURES, seasonOf, utcDay, type AlphabetEntry, type MyGames, type RewardEntry, type SeasonBoard, type StairsEntry, type StarEvents, type SubmissionForReview } from "@kaizo/shared";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createApp } from "../src/app";
import { createSession } from "../src/auth/session";
import type { Db } from "../src/db/client";
import * as schema from "../src/db/schema";
import type { Env } from "../src/env";
import { ensureEvents } from "../src/games/events";
import { closeSeason } from "../src/games/seasons";
import { balance, spend } from "../src/games/settle";
import { missingStore } from "../src/images/store";

let dir: string;
let client: Client;
let db: Db;
let app: ReturnType<typeof createApp>;
let statements = 0;
const today = utcDay(Date.now());

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "kaizo-games-"));
  client = createClient({ url: `file:${join(dir, "test.db").replaceAll("\\", "/")}` });
  db = drizzle(client, { schema, logger: { logQuery: () => void statements++ } }) as Db;
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  app = createApp(() => db, () => missingStore);
});

after(() => {
  client.close();
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows can hold the file a moment longer; it's in the temp folder either way.
  }
});

const PLAYER = 2; // user ids
const MOD = 1;
let tokens: Record<number, string>;

/**
 * 100 stars in hack 1 (ids 1–100, tiers going round 1–21), each cleared by two old players. Account 2 is player 1.
 * Ann and Bob have old clears of 21 more stars, one per tier, so the letter S and every step are filled
 * already and a clear pays only for itself. noOldClears() removes them.
 */
beforeEach(async () => {
  const clears = Array.from({ length: 100 }, (_, i) => `(${i + 1}, 3, 'https://youtu.be/a${i}', 1, 'approved'), (${i + 1}, 4, 'https://youtu.be/b${i}', 2, 'approved')`);
  await client.executeMultiple(`
    delete from badges; delete from rewards; delete from submissions; delete from star_events; delete from audit_log; delete from tier_votes; delete from records;
    delete from star_hacks; delete from stars; delete from hacks; delete from users; delete from players; delete from computed_cache;
    insert into players (id, slug, display_name) values (1, 'ann', 'Ann'), (2, 'bob', 'Bob'), (3, 'old', 'Old'), (4, 'older', 'Older');
    insert into users (id, display_name, role, player_id) values (1, 'Mod', 'mod', null), (2, 'Ann', 'beta', 1), (3, 'Bob', 'beta', 2);
    insert into hacks (id, abbreviation, url) values (1, 'H', 'https://example.com');
    insert into stars (id, slug, stage, name, tier) values ${Array.from({ length: 100 }, (_, i) => `(${i + 1}, 's${i + 1}', 'Stage', 'Star ${i + 1}', ${(i % 21) + 1})`).join()};
    insert into star_hacks (star_id, hack_id) select id, 1 from stars;
    insert into stars (id, slug, stage, name, tier) values ${Array.from({ length: 21 }, (_, i) => `(${i + 101}, 'old${i + 1}', 'Stage', 'Star', ${i + 1})`).join()};
    insert into records (star_id, player_id, status) select id, 1, 'approved' from stars where id > 100 union all select id, 2, 'approved' from stars where id > 100;
    insert into records (star_id, player_id, video_url, completion_order, status) values ${clears.join()};
  `);
  tokens = { 1: await createSession(db, 1), 2: await createSession(db, 2), 3: await createSession(db, 3) };
});

async function call<T = unknown>(as: number | null, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(as ? { Authorization: `Bearer ${tokens[as]}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { TURSO_DATABASE_URL: "" } as Env,
  );
  return { status: res.status, body: (res.status === 204 ? null : await res.json()) as T };
}
const noOldClears = () => client.execute("delete from records where star_id > 100");
const coins = () => balance(db, PLAYER);
const games = async () => (await call<MyGames>(PLAYER, "GET", "/games/me")).body;
let video = 0;
async function submit(starId: number, extra: Record<string, unknown> = {}) {
  const r = await call<{ id: number; error?: string }>(PLAYER, "POST", "/submissions", { starId, videoUrl: `https://youtu.be/new${video++}`, achievedAt: today, ...extra });
  return { ...r, id: r.body.id };
}
async function approve(id: number, body: unknown = {}) {
  const r = await call<{ recordId: number | null }>(MOD, "POST", `/submissions/${id}/approve`, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.recordId!;
}
/** Puts the daily star on star 1 and the weekly easy star on star 2, with nothing else picked by chance. */
async function fixEvents() {
  await ensureEvents(db);
  await client.executeMultiple(`
    update star_events set star_id = 50, tier = 8;
    update star_events set star_id = 1, tier = 1 where kind = 'daily' and starts_at = '${today}T00:00:00.000Z';
    update star_events set star_id = 2, tier = 2 where slot = 'easy' and starts_at <= '${today}T00:00:00.000Z';
  `);
}

test("approving a dated clear pays once, and removing it takes the coins back", async () => {
  const { id } = await submit(10);
  assert.equal(await coins(), 0);
  const record = await approve(id);
  assert.equal(await coins(), 10);
  assert.equal((await call(MOD, "POST", `/submissions/${id}/approve`, {})).status, 404);
  assert.equal(await coins(), 10);

  assert.equal((await call(MOD, "DELETE", `/mod/records/${record}`)).status, 204);
  assert.equal(await coins(), 0);
  // Reverting the removal puts the clear and its coins back.
  const entry = (await client.execute("select max(id) as id from audit_log where action = 'record.delete'")).rows[0]!.id;
  assert.equal((await call(MOD, "POST", `/mod/audit/${entry}/revert`)).status, 200);
  assert.equal(await coins(), 10);
  assert.equal((await client.execute("select count(*) as n from rewards")).rows[0]!.n, 1);
});

test("undated and old clears pay nothing, until a mod adds a fresh date", async () => {
  const undated = await approve((await submit(10, { achievedAt: null })).id);
  await approve((await submit(11, { achievedAt: "2020-01-01" })).id);
  assert.equal(await coins(), 0);
  await call(MOD, "PATCH", `/mod/records/${undated}`, { achievedAt: today });
  assert.equal(await coins(), 10);
  await call(MOD, "PATCH", `/mod/records/${undated}`, { achievedAt: "2020-01-01" });
  assert.equal(await coins(), 0);
});

test("moving a clear to another player moves its coins", async () => {
  const record = await approve((await submit(10)).id);
  await call(MOD, "PATCH", `/mod/records/${record}`, { playerId: 2 });
  assert.equal(await coins(), 0);
  assert.equal(await balance(db, 3), 10);
  await call(MOD, "PATCH", `/mod/records/${record}`, { playerId: 1 });
  assert.equal(await coins(), 10);
  assert.equal(await balance(db, 3), 0);
});

test("a clear a mod adds pays, and clears pay at most 100 a day", async () => {
  for (let s = 1; s <= 12; s++) assert.equal((await call(MOD, "POST", `/mod/stars/${s}/records`, { playerId: 1, achievedAt: today })).status, 201);
  assert.equal(await coins(), 100);
});

test("a 78-star full hack pays 50 coins in under 50 statements", async () => {
  await client.execute("update stars set archived_at = '2026-01-01' where id between 79 and 100");
  const plan = (await call<{ spotCheck: number[]; stars: { star: { id: number } }[] }>(PLAYER, "GET", "/submissions/hack/1")).body;
  assert.equal(plan.stars.length, 78);
  const links = plan.stars.map((s) => ({ starId: s.star.id, videoUrl: `https://youtu.be/run?t=${s.star.id}` }));
  const sub = await call<{ id: number }>(PLAYER, "POST", "/submissions/hack", { hackId: 1, videoUrls: ["https://youtu.be/run"], links, spotCheck: plan.spotCheck, achievedAt: today });
  assert.equal(sub.status, 201, JSON.stringify(sub.body));
  statements = 0;
  await approve(sub.body.id);
  assert.ok(statements < 45, `${statements} statements`);
  assert.equal(await coins(), 50);
  assert.equal((await client.execute("select count(*) as n from records where player_id = 1 and star_id <= 100")).rows[0]!.n, 78);
});

test("a fresh clear pays for each empty letter and dark step it fills, once", async () => {
  await noOldClears();
  await client.execute("update stars set name = '15 Zesty Gyatts' where id = 10");
  await approve((await submit(10)).id); // Z and S (Stage), Low 4
  assert.equal(await coins(), 10 + 5 + 5 + 10);
  await approve((await submit(31)).id); // S again, the same step
  assert.equal(await coins(), 40);
  await approve((await submit(11)).id); // S again, a new step
  assert.equal(await coins(), 60);
  const history = (await call<RewardEntry[]>(PLAYER, "GET", "/games/rewards")).body;
  assert.deepEqual(history.filter((r) => r.kind === "letter").map((r) => r.note?.letter).sort(), ["S", "Z"]);
  assert.deepEqual(history.filter((r) => r.kind === "stairs").map((r) => r.note?.step).sort((a, b) => a! - b!), [10, 11]);
});

test("an undated clear fills its letter and step without paying, and later clears don't pay for them", async () => {
  await noOldClears();
  await approve((await submit(10, { achievedAt: null })).id);
  assert.equal(await coins(), 0);
  await approve((await submit(31)).id);
  assert.equal(await coins(), 10);
});

test("letters and steps go with a removed clear and come back with it, even after others filled them", async () => {
  await noOldClears();
  const record = await approve((await submit(10)).id);
  assert.equal(await coins(), 25);
  await approve((await submit(31)).id);
  assert.equal(await coins(), 35);
  // Fixing the date keeps what the clear paid, and so does a tier change.
  await client.execute("update stars set tier = 12 where id = 10");
  await call(MOD, "PATCH", `/mod/records/${record}`, { achievedAt: addDays(today, 1) });
  assert.equal(await coins(), 35 + 10, "the new step pays, the old one stays paid");
  await call(MOD, "PATCH", `/mod/records/${record}`, { achievedAt: "2020-01-01" });
  assert.equal(await coins(), 10);
});

test("a full hack that fills every step stays under 50 statements", async () => {
  await noOldClears();
  await client.execute("update stars set archived_at = '2026-01-01' where id > 78");
  const plan = (await call<{ spotCheck: number[]; stars: { star: { id: number } }[] }>(PLAYER, "GET", "/submissions/hack/1")).body;
  const links = plan.stars.map((s) => ({ starId: s.star.id, videoUrl: `https://youtu.be/run?t=${s.star.id}` }));
  const sub = await call<{ id: number }>(PLAYER, "POST", "/submissions/hack", { hackId: 1, videoUrls: ["https://youtu.be/run"], links, spotCheck: plan.spotCheck, achievedAt: today });
  statements = 0;
  await approve(sub.body.id);
  assert.ok(statements < 45, `${statements} statements`);
  assert.equal(await coins(), 50 + 5 + 21 * 10);
});

test("the alphabet and stairs rankings follow the clears, without banned players", async () => {
  await noOldClears();
  await client.execute("update stars set name = 'Quartz' where id = 5");
  const alphabet = async () => (await call<AlphabetEntry[]>(PLAYER, "GET", "/games/alphabet")).body.map((e) => [e.rank, e.player.slug, e.letters]);
  const climbs = async () => (await call<StairsEntry[]>(PLAYER, "GET", "/games/stairs")).body.map((e) => [e.rank, e.player.slug, e.steps, e.run]);
  assert.deepEqual(await alphabet(), [[1, "old", 2], [1, "older", 2]]);
  assert.deepEqual(await climbs(), [[1, "old", 21, 21], [1, "older", 21, 21]]);
  await approve((await submit(1)).id);
  await approve((await submit(3)).id);
  assert.deepEqual(await alphabet(), [[1, "old", 2], [1, "older", 2], [3, "ann", 1]]);
  assert.deepEqual((await climbs())[2], [3, "ann", 2, 1]);
  await client.executeMultiple("update players set banned_at = '2027-01-01' where id = 3; delete from computed_cache;");
  assert.deepEqual(await alphabet(), [[1, "older", 2], [2, "ann", 1]]);
});

test("a first vote pays 2 coins, once", async () => {
  await approve((await submit(10, { vote: { lowerStarId: null, upperStarId: null, pickedTier: 9 } })).id);
  assert.equal(await coins(), 12);
  const vote = { lowerStarId: null, upperStarId: null, pickedTier: 10 };
  await call(PLAYER, "PUT", "/stars/10/my-vote", vote);
  await call(PLAYER, "DELETE", "/stars/10/my-vote");
  await call(PLAYER, "PUT", "/stars/10/my-vote", vote);
  assert.equal(await coins(), 12);
});

test("spending more than the balance, or the same thing twice, is refused", async () => {
  await approve((await submit(10)).id);
  assert.equal(await spend(db, PLAYER, { key: "a", kind: "mod", coins: 11 }), false);
  const both = await Promise.all([spend(db, PLAYER, { key: "b", kind: "mod", coins: 6 }), spend(db, PLAYER, { key: "c", kind: "mod", coins: 6 })]);
  assert.deepEqual(both.sort(), [false, true]);
  assert.equal(await coins(), 4);
  assert.equal(await spend(db, PLAYER, { key: both[0] ? "b" : "c", kind: "mod", coins: 5 }), false);
});

test("mods give and take coins with a reason, and players can't", async () => {
  assert.equal((await call(MOD, "POST", "/mod/games/coins", { userId: PLAYER, coins: 50 })).status, 400);
  assert.deepEqual((await call(MOD, "POST", "/mod/games/coins", { userId: PLAYER, coins: 50, reason: "Helped out" })).body, { coins: 50 });
  assert.deepEqual((await call(MOD, "POST", "/mod/games/coins", { userId: PLAYER, coins: -60, reason: "Mistake" })).body, { coins: -10 });
  assert.equal((await call(MOD, "POST", "/mod/games/coins", { userId: MOD, coins: 5, reason: "Me" })).status, 403);
  assert.equal((await call(PLAYER, "POST", "/mod/games/coins", { userId: PLAYER, coins: 5, reason: "Me" })).status, 403);
  assert.equal((await client.execute("select count(*) as n from audit_log where action = 'coins.adjust'")).rows[0]!.n, 2);
  const history = (await call<RewardEntry[]>(PLAYER, "GET", "/games/rewards")).body;
  assert.deepEqual(history.map((r) => [r.coins, r.note?.reason]), [[-60, "Mistake"], [50, "Helped out"]]);
});

test("events are picked by themselves, once, inside their tiers, without repeats", async () => {
  await Promise.all([ensureEvents(db), ensureEvents(db)]);
  await ensureEvents(db);
  const rows = (await client.execute("select kind, slot, tier, star_id, starts_at from star_events")).rows;
  assert.ok(rows.length >= 11, `${rows.length} events`);
  assert.equal(new Set(rows.map((r) => `${r.kind}${r.slot}${r.starts_at}`)).size, rows.length);
  assert.equal(new Set(rows.map((r) => r.star_id)).size, rows.length);
  for (const r of rows) if (r.slot === "hard") assert.ok(Number(r.tier) >= 13);
  // Only the ones on now are public: today's star and three weekly ones.
  const events = (await call<StarEvents>(PLAYER, "GET", "/games/events")).body;
  assert.equal(events.current.length, 4);
  assert.ok([...events.current, ...events.past].every((e) => Date.parse(e.startsAt) <= Date.now()));
  // A new day gets its star too.
  await ensureEvents(db, Date.now() + 30 * 86_400_000);
  const later = addDays(today, 30);
  assert.equal((await client.execute(`select count(*) as n from star_events where kind = 'daily' and starts_at like '${later}%'`)).rows[0]!.n, 1);
});

test("an upcoming pick whose star is archived is replaced", async () => {
  await ensureEvents(db);
  const tomorrow = `${addDays(today, 1)}T00:00:00.000Z`;
  const pick = async () => (await client.execute(`select star_id from star_events where kind = 'daily' and starts_at = '${tomorrow}'`)).rows[0]!.star_id;
  const star = await pick();
  await client.execute(`update stars set archived_at = '2026-01-01' where id = ${star}`);
  await ensureEvents(db);
  assert.notEqual(await pick(), star);
});

test("a first clear of the daily star counts for it", async () => {
  await fixEvents();
  const { id } = await submit(1);
  assert.deepEqual(Object.values((await games()).events), ["pending"]);
  await approve(id);
  assert.equal(await coins(), 30);
  const me = await games();
  assert.deepEqual(me.season, { id: seasonOf(today), points: 1, rank: 1 });
  const events = (await call<StarEvents>(PLAYER, "GET", "/games/events")).body;
  assert.deepEqual(events.current.find((e) => e.kind === "daily")!.entries.map((e) => e.player.slug), ["ann"]);
});

test("beating the weekly star again pays once and adds no clear", async () => {
  await client.execute("insert into records (star_id, player_id, video_url, status) values (2, 1, 'https://youtu.be/mine', 'approved')");
  await fixEvents();
  const before = (await client.execute("select * from records where player_id = 1")).rows.map((r) => Object.values(r));
  const epoch = async () => (await client.execute("select epoch from computed_cache where key = '__epoch'")).rows[0]?.epoch;

  assert.match((await submit(2, { achievedAt: null })).body.error!, /date/);
  assert.match((await submit(2, { videoUrl: "https://youtu.be/mine" })).body.error!, /new video/);
  assert.match((await submit(2, { videoUrl: null, noVideoReason: "none" })).body.error!, /new video/);
  const { id, status } = await submit(2);
  assert.equal(status, 201);
  const [review] = (await call<SubmissionForReview[]>(MOD, "GET", "/submissions")).body;
  assert.equal(review!.event!.kind, "weekly");
  assert.equal(review!.event!.repeat, true);

  const listEpoch = await epoch();
  assert.equal(await approve(id), null);
  assert.equal(await epoch(), listEpoch, "the stored list was kept");
  assert.equal(await coins(), 50);
  assert.equal((await games()).season.points, 10);
  assert.deepEqual((await client.execute("select * from records where player_id = 1")).rows.map((r) => Object.values(r)), before);
  assert.equal((await submit(2)).status, 409);
});

test("a star that's no event can't be submitted twice, and an undated first clear counts only as a clear", async () => {
  await fixEvents();
  await approve((await submit(10)).id);
  assert.equal((await submit(10)).status, 409);
  await approve((await submit(1, { achievedAt: null })).id);
  assert.equal(await coins(), 10);
  // It can still be beaten again for the event.
  await approve((await submit(1)).id);
  assert.equal(await coins(), 30);
});

test("removing a clear takes the event reward and the board entry with it", async () => {
  await fixEvents();
  const record = await approve((await submit(1)).id);
  assert.equal((await games()).season.rank, 1);
  await call(MOD, "DELETE", `/mod/records/${record}`);
  assert.equal(await coins(), 0);
  assert.equal((await games()).season.rank, null);
  const events = (await call<StarEvents>(PLAYER, "GET", "/games/events")).body;
  assert.equal(events.current.find((e) => e.kind === "daily")!.entries.length, 0);
  const entry = (await client.execute("select max(id) as id from audit_log where action = 'record.delete'")).rows[0]!.id;
  await call(MOD, "POST", `/mod/audit/${entry}/revert`);
  assert.equal(await coins(), 30);
});

test("mods can swap a pick until someone submits for it", async () => {
  await fixEvents();
  const daily = (await call<StarEvents>(PLAYER, "GET", "/games/events")).body.current.find((e) => e.kind === "daily")!;
  assert.equal((await call(PLAYER, "PUT", `/mod/games/events/${daily.id}`, { starId: 7 })).status, 403);
  assert.equal((await call(MOD, "PUT", `/mod/games/events/${daily.id}`, { starId: 2 })).status, 409, "already the weekly star");
  assert.equal((await call(MOD, "PUT", `/mod/games/events/${daily.id}`, { starId: 7 })).status, 200);
  assert.equal((await call<StarEvents>(PLAYER, "GET", "/games/events")).body.current.find((e) => e.kind === "daily")!.star.id, 7);
  assert.equal((await call(MOD, "PUT", `/mod/games/events/${daily.id}`, { starId: null })).status, 200);
  const star = (await call<StarEvents>(PLAYER, "GET", "/games/events")).body.current.find((e) => e.kind === "daily")!.star.id;
  assert.notEqual(star, 7);
  await submit(star);
  assert.equal((await call(MOD, "PUT", `/mod/games/events/${daily.id}`, { starId: 7 })).status, 409);
});

test("a finished season gives its badges once, without banned players", async () => {
  await client.executeMultiple(`
    insert into players (id, slug, display_name, banned_at) values (5, 'e', 'E', null), (6, 'f', 'F', null), (7, 'g', 'G', '2027-01-01'), (8, 'h', 'H', null);
    insert into users (id, display_name, player_id) values (5, 'E', 5), (6, 'F', 6), (7, 'G', 7), (8, 'H', 8);
    insert into rewards (user_id, key, kind, points, season) values
      (2, 'x', 'weekly', 500, '2027-Q1'), (3, 'x', 'weekly', 400, '2027-Q1'), (5, 'x', 'daily', 300, '2027-Q1'),
      (6, 'x', 'daily', 100, '2027-Q1'), (7, 'x', 'daily', 900, '2027-Q1'), (8, 'x', 'daily', 99, '2027-Q1');
  `);
  await closeSeason(db, Date.parse("2027-04-10"));
  assert.equal((await client.execute("select count(*) as n from badges")).rows[0]!.n, 0, "late approvals still count");
  await closeSeason(db, Date.parse("2027-04-15"));
  await closeSeason(db, Date.parse("2027-04-16"));
  const rows = (await client.execute("select user_id, key from badges order by user_id")).rows.map((r) => [r.user_id, r.key]);
  assert.deepEqual(rows, [[2, "season-1"], [3, "season-2"], [5, "season-3"], [6, "season-100"]]);
  assert.deepEqual((await call(PLAYER, "GET", "/games/players/1/badges")).body, [{ key: "season-1", season: "2027-Q1" }]);
  const board = (await call<SeasonBoard>(PLAYER, "GET", "/games/season")).body;
  if (board.season === "2027-Q1") assert.deepEqual(board.entries.map((e) => e.points), [500, 400, 300, 100, 99]);
  assert.equal((await call(PLAYER, "GET", "/games/season?season=2099-Q1")).status, 404);
});

test("while games are in beta, only testers and up see them or get coins", { skip: FEATURES.games === "everyone" }, async () => {
  await fixEvents();
  await client.execute("update users set role = 'user' where id = 2");
  const paths = ["/games/events", "/games/alphabet", "/games/stairs", "/games/season", "/games/me", "/games/rewards", "/games/players/1/badges"];
  for (const path of paths) {
    assert.equal((await call(null, "GET", path)).status, 401, path);
    assert.equal((await call(PLAYER, "GET", path)).status, 403, path);
    assert.equal((await call(3, "GET", path)).status, 200, path); // beta
    assert.equal((await call(MOD, "GET", path)).status, 200, path);
  }
  assert.equal((await call(3, "GET", "/mod/games/events")).status, 403);

  // The daily star is an ordinary star to everyone else: it pays nothing and can't be repeated.
  const { id } = await submit(1);
  assert.equal((await client.execute("select event_id from submissions")).rows[0]!.event_id, null);
  await approve(id);
  assert.equal(Number((await client.execute("select count(*) as n from rewards")).rows[0]!.n), 0);
  assert.equal((await submit(1)).status, 409);
});

test("admins make beta testers, mods can't", async () => {
  assert.equal((await call(MOD, "PATCH", "/users/3", { role: "user" })).status, 403);
  await client.execute("update users set role = 'admin' where id = 1");
  assert.equal((await call(MOD, "PATCH", "/users/3", { role: "tester" })).status, 400);
  const r = await call<{ role: string }>(MOD, "PATCH", "/users/3", { role: "beta" });
  assert.deepEqual([r.status, r.body.role], [200, "beta"]);
});

// Coins, season points and the daily and weekly stars, through the real API against a throwaway database.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { addDays, addMonths, FEATURES, GAMES, monthOf, seasonOf, utcDay, type AlphabetEntry, type BingoCardForReview, type BingoMonth, type BingoSquare, type BossBoard, type DuelDetail, type DuelList, type Looks, type MyBingo, type MyShop, type TitleForReview, type Bounty, type BountyBoard, type GuessAnswer, type GuessDay, type GuessPick, type ActivityItem, type Badge, type MyFirstSteps, type MyGames, type PackDetail, type PackForReview, type PackSummary, type PlayerDetail, type RewardEntry, type SeasonBoard, type StairsEntry, type StarDetail, type StarEvents, type StarterStar, type SubmissionForReview } from "@kaizo/shared";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createApp } from "../src/app";
import { createSession } from "../src/auth/session";
import type { Db } from "../src/db/client";
import * as schema from "../src/db/schema";
import type { Env } from "../src/env";
import { ensureEvents } from "../src/games/events";
import { closeDueBounties, topUpBounties } from "../src/games/bounties";
import { nightly, nightlyLater } from "../src/games/nightly";
import { closeSeason } from "../src/games/seasons";
import { balance, spend } from "../src/games/wallet";
import { missingStore } from "../src/images/store";

let dir: string;
let client: Client;
let db: Db;
let app: ReturnType<typeof createApp>;
let statements = 0;
let deadVideos: string[] = [];
const today = utcDay(Date.now());

before(async () => {
  // No test asks YouTube anything: every video "exists", except the ones listed here.
  globalThis.fetch = async (url) => new Response("{}", { status: deadVideos.some((v) => decodeURIComponent(String(url)).endsWith(`v=${v}`)) ? 404 : 200 });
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
    delete from user_looks; delete from boss_fights; delete from bingo_cards; delete from duels;
    delete from bounties; delete from star_packs; delete from guess_rounds; delete from guesses; delete from guess_totals; delete from pack_reports; delete from star_pack_stars;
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
  assert.deepEqual(me.season, { id: seasonOf(today), points: 1 + GAMES.rewards.boss.hit.points, rank: 1 });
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
  assert.equal((await games()).season.points, 10 + GAMES.rewards.boss.hit.points);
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
  const paths = ["/games/events", "/games/alphabet", "/games/stairs", "/games/season", "/games/me", "/games/rewards", "/games/players/1/badges", "/games/packs", "/games/guess/today", "/games/bounties"];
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

// ---------- star packs ----------

const pack = (stars: number[], extra: Record<string, unknown> = {}) => ({ title: "Lava stars", description: null, stars: stars.map((starId) => ({ starId, note: null })), ...extra });
async function publishPack(as: number, stars: number[], feature = false) {
  const { slug } = (await call<{ slug: string }>(as, "POST", "/games/packs", pack(stars))).body;
  const { id } = (await call<PackDetail>(as, "GET", `/games/packs/${slug}`)).body;
  assert.equal((await call(as, "POST", `/games/packs/${id}/publish`)).status, 200);
  if (feature) assert.equal((await call(MOD, "POST", `/mod/games/packs/${id}`, { action: "feature" })).status, 200);
  return { id, slug };
}

test("a pack is a draft until it's published, and only its author and mods can change it", async () => {
  assert.equal((await call(1, "POST", "/games/packs", pack([1, 2, 3]))).status, 403, "no player, no pack");
  const made = await call<{ slug: string }>(2, "POST", "/games/packs", pack([1, 2]));
  assert.equal(made.status, 201);
  assert.equal(made.body.slug, "lava-stars");
  const url = `/games/packs/${made.body.slug}`;
  const { id, mine } = (await call<PackDetail>(2, "GET", url)).body;
  assert.equal(mine, true);
  assert.equal((await call(3, "GET", url)).status, 404);
  assert.equal((await call(2, "POST", `/games/packs/${id}/publish`)).status, 400, "two stars are too few");
  assert.equal((await call(3, "PUT", `/games/packs/${id}`, pack([1, 2, 3]))).status, 404);
  assert.equal((await call(2, "PUT", `/games/packs/${id}`, pack([3, 1, 2], { stars: [{ starId: 3, note: "Start  here" }, { starId: 1 }, { starId: 2 }] }))).status, 200);
  assert.equal((await call(2, "POST", `/games/packs/${id}/publish`)).status, 200);
  const seen = (await call<PackDetail>(3, "GET", url)).body;
  assert.deepEqual([seen.stars, seen.mine, seen.status, seen.finished], [[3, 1, 2], false, "published", 2], "the two old players have cleared everything");
  assert.equal(seen.notes[3], "Start here");
  assert.equal("userId" in seen, false);
  assert.equal((await call<PackSummary[]>(3, "GET", "/games/packs")).body.length, 1);
  assert.equal((await call(2, "PUT", `/games/packs/${id}`, pack([1, 2]))).status, 400);
  await client.execute("update stars set archived_at = '2026-01-01' where id = 1");
  await client.execute("delete from computed_cache");
  assert.deepEqual((await call<PackDetail>(3, "GET", url)).body.stars, [3, 2]);
  assert.equal((await call(2, "DELETE", `/games/packs/${id}`)).status, 204);
  assert.equal((await call(2, "GET", url)).status, 404);
});

test("pack rules: stars on the list, once each, words, and ten per player", async () => {
  const bad = async (body: unknown) => (await call(2, "POST", "/games/packs", body)).status;
  assert.equal(await bad(pack([1, 1, 2])), 400);
  assert.equal(await bad(pack([999])), 400);
  assert.equal(await bad(pack(Array.from({ length: 31 }, (_, i) => i + 1))), 400);
  assert.equal(await bad(pack([1], { title: "f a g g o t s" })), 400);
  assert.equal(await bad(pack([1], { stars: [{ starId: 1, note: "retard" }] })), 400);
  assert.equal(await bad(pack([1], { title: "\u200b" })), 400);
  for (let i = 0; i < 10; i++) assert.equal(await bad(pack([1], { title: "New" })), 201);
  assert.equal(await bad(pack([1])), 409);
  const slugs = (await call<PackSummary[]>(2, "GET", "/games/packs/mine")).body.map((p) => p.slug);
  assert.equal(new Set(slugs).size, 10);
  assert.ok(!slugs.includes("new"));
});

test("a featured pack pays for stars cleared since, once, and its author too", async () => {
  await approve((await submit(1, { achievedAt: null })).id);
  const { id } = await publishPack(3, [1, 2, 3], true);
  await approve((await submit(2)).id);
  assert.equal(await coins(), 10);
  const last = await approve((await submit(3)).id);
  assert.equal(await coins(), 20 + 20, "two of the three were fresh");
  assert.equal(await balance(db, 3), 10);
  const row = (await call<RewardEntry[]>(2, "GET", "/games/rewards")).body.find((r) => r.kind === "pack")!;
  assert.deepEqual(row.note, { pack: "Lava stars", packSlug: "lava-stars" });
  // Its author can't swap a star any more, but can still fix the title.
  assert.equal((await call(3, "PUT", `/games/packs/${id}`, pack([1, 2, 4]))).status, 403);
  assert.equal((await call(3, "PUT", `/games/packs/${id}`, pack([3, 2, 1], { title: "Hot stars" }))).status, 200);
  assert.equal((await call(3, "DELETE", `/games/packs/${id}`)).status, 409);
  // Taking a clear back takes the pack's coins back too, whichever clear it was.
  await call(MOD, "DELETE", `/mod/records/${last}`);
  assert.equal(await coins(), 10);
  assert.equal(await balance(db, 3), 0);
  await approve((await submit(3)).id);
  assert.equal(await coins(), 40);
  assert.equal(await balance(db, 3), 10);
});

test("a pack that isn't featured, or is your own, pays its author nothing", async () => {
  await publishPack(3, [1, 2, 3]);
  await publishPack(2, [4, 5, 6], true);
  for (const s of [1, 2, 3]) await approve((await submit(s)).id);
  assert.equal(await coins(), 30);
  for (const s of [4, 5, 6]) await approve((await submit(s)).id);
  assert.equal(await coins(), 60 + 30);
  assert.equal(await balance(db, 3), 0);
});

test("reports reach the mods, who can hide a pack", async () => {
  const { id, slug } = await publishPack(3, [1, 2, 3], true);
  assert.equal((await call(2, "POST", `/games/packs/${id}/report`, { reason: "Rude title" })).status, 200);
  const queue = async () => (await call<PackForReview[]>(MOD, "GET", "/mod/games/packs")).body;
  assert.deepEqual((await queue())[0]!.reports.map((r) => [r.by, r.reason]), [["Ann", "Rude title"]]);
  assert.equal((await call(2, "POST", `/mod/games/packs/${id}`, { action: "hide" })).status, 403);
  assert.equal((await call(MOD, "POST", `/mod/games/packs/${id}`, { action: "hide" })).status, 200);
  assert.equal((await call(2, "GET", `/games/packs/${slug}`)).status, 404);
  assert.equal((await call<PackDetail>(3, "GET", `/games/packs/${slug}`)).body.status, "hidden");
  assert.equal((await call(3, "PUT", `/games/packs/${id}`, pack([1, 2, 3]))).status, 403);
  assert.deepEqual((await queue()).map((p) => [p.status, p.reports.length]), [["hidden", 0]]);
  await call(MOD, "POST", `/mod/games/packs/${id}`, { action: "unhide" });
  const back = (await call<PackDetail>(2, "GET", `/games/packs/${slug}`)).body;
  assert.deepEqual([back.status, back.featured], ["published", false]);
});

// ---------- guess the tier ----------

const guessRow = async (round: number) => (await client.execute({ sql: "select tier, star_id as star from guess_rounds where day = ? and round = ?", args: [today, round] })).rows[0] as unknown as { tier: number; star: number };

test("five clips a day, the same for everyone, that don't say what they are", async () => {
  // Star 22 is tier 1 too; its videos are gone. Star 43's have a start time.
  deadVideos = ["a21", "b21"];
  await client.execute("update records set video_url = 'https://youtu.be/z?t=90' where star_id = 43");
  const res = await call<GuessDay>(2, "GET", "/games/guess/today");
  deadVideos = [];
  assert.equal(res.body.rounds.length, 5);
  assert.deepEqual(res.body.rounds.map((r) => Object.keys(r).sort()), Array(5).fill(["round", "videoId"]));
  assert.deepEqual((await call<GuessDay>(3, "GET", "/games/guess/today")).body.rounds, res.body.rounds);
  const rows = (await client.execute("select tier, star_id from guess_rounds")).rows;
  assert.ok(rows.every((r) => r.star_id !== 22 && r.star_id !== 43));
  // Whole tiers 1, 2–3, 4–5, 6–7 and (nothing being that hard here) anything else.
  const whole = rows.map((r) => Math.ceil(Number(r.tier) / 3));
  for (const [lo, hi] of [[1, 1], [2, 3], [4, 5], [6, 7]]) assert.ok(whole.some((w) => w >= lo! && w <= hi!), `${whole}`);
});

test("the first guess is final, and the fifth pays", async () => {
  await call(2, "GET", "/games/guess/today");
  const first = await guessRow(1);
  const wrong = first.tier === 1 ? 3 : first.tier - 2 || 3;
  const off = Math.abs(wrong - first.tier);
  const guess = (round: number, tier: number, as = 2) => call<GuessAnswer>(as, "POST", `/games/guess/${today}/${round}`, { guess: tier });
  const a = (await guess(1, wrong)).body;
  assert.deepEqual([a.score, a.tier, a.star.id, a.guesses], [100 - 10 * off, first.tier, first.star, 1]);
  const again = (await guess(1, first.tier)).body;
  assert.deepEqual([again.guess, again.score, again.guesses], [wrong, a.score, 1]);
  assert.equal((await guess(1, first.tier, 3)).body.guesses, 2);
  assert.equal((await guess(9, 1)).status, 404);
  assert.equal((await guess(2, 0)).status, 400);
  assert.equal((await call(2, "POST", `/games/guess/${addDays(today, -2)}/1`, { guess: 1 })).status, 410);
  for (const round of [2, 3, 4]) await guess(round, (await guessRow(round)).tier);
  assert.equal(await coins(), 0);
  await guess(5, (await guessRow(5)).tier);
  const total = 400 + a.score;
  assert.equal(await coins(), Math.floor(total / 50));
  assert.equal((await games()).season.points, Math.floor(total / 100));
  await guess(5, 1);
  assert.equal(await coins(), Math.floor(total / 50));
  assert.equal((await call<GuessDay>(2, "GET", "/games/guess/today")).body.answers.length, 5);
});

test("a mod can swap a clip until someone guesses it", async () => {
  await call(MOD, "GET", "/mod/games/guess");
  const clips = (await call<GuessPick[]>(MOD, "GET", "/mod/games/guess")).body;
  assert.equal(new Set(clips.map((x) => x.day)).size, 3);
  const before = await guessRow(1);
  assert.equal((await call(MOD, "PUT", `/mod/games/guess/${today}/1`, { starId: null })).status, 200);
  assert.notEqual((await guessRow(1)).star, before.star);
  await call(2, "POST", `/games/guess/${today}/1`, { guess: 1 });
  assert.equal((await call(MOD, "PUT", `/mod/games/guess/${today}/1`, { starId: null })).status, 409);
  assert.equal((await call(2, "PUT", `/mod/games/guess/${today}/2`, { starId: null })).status, 403);
});

// ---------- bounties ----------

const give = (userId: number, n: number) => call(MOD, "POST", "/mod/games/coins", { userId, coins: n, reason: "test" });
const stake = (as: number, starId: number, n: number) => call<{ id: number }>(as, "POST", "/games/bounties", { starId, coins: n });
const board = async () => (await call<BountyBoard>(2, "GET", "/games/bounties")).body;
const bountyOn = async (starId: number): Promise<Bounty | undefined> => (await board()).open.find((b) => b.star.id === starId);

test("players' coins make a pot, and the first fresh clear takes it", async () => {
  await give(3, 100);
  assert.equal((await stake(3, 10, 5)).status, 400);
  assert.equal((await stake(3, 10, 101)).status, 409);
  assert.equal((await client.execute("select count(*) as n from bounties")).rows[0]!.n, 0, "a refused stake leaves no empty bounty");
  assert.equal((await stake(3, 10, 30)).status, 201);
  assert.equal((await stake(3, 10, 20)).status, 201);
  assert.equal(await balance(db, 3), 50);
  const b = (await bountyOn(10))!;
  assert.deepEqual([b.pot, b.sitePot, b.stakes], [50, 0, [{ player: { slug: "bob", displayName: "Bob" }, coins: 50 }]]);
  const record = await approve((await submit(10)).id);
  assert.equal(await coins(), 10 + 50);
  assert.ok((await games()).season.points > 0);
  assert.equal(await bountyOn(10), undefined);
  assert.equal((await board()).claims[0]!.player.slug, "ann");
  // Removing the clear opens it again, and a new one takes it.
  await call(MOD, "DELETE", `/mod/records/${record}`);
  assert.equal(await coins(), 0);
  assert.equal((await bountyOn(10))!.pot, 50);
  await approve((await submit(10)).id);
  assert.equal(await coins(), 60);
});

test("no bounty for your own coins, an old clear, or one sent in before it", async () => {
  await give(2, 50);
  await stake(2, 10, 20);
  await approve((await submit(10)).id);
  assert.equal(await coins(), 50 - 20 + 10);
  assert.equal((await bountyOn(10))!.pot, 20);

  await give(3, 100);
  const early = await submit(11);
  await client.execute(`update submissions set created_at = '2026-01-01 00:00:00' where id = ${early.id}`);
  await stake(3, 11, 20);
  await approve(early.id);
  assert.ok(await bountyOn(11));

  await stake(3, 12, 20);
  await approve((await submit(12, { achievedAt: "2020-01-01" })).id);
  assert.ok(await bountyOn(12));
});

test("a bounty waits for an earlier submission, and goes to the next one when that's rejected or withdrawn", async () => {
  await client.execute("insert into rewards (user_id, key, kind, coins, season) values (1, 'test', 'mod', 100, '2026-Q4')"); // a mod can't give themselves coins
  for (const [star, end] of [[10, "reject"], [11, "withdraw"], [12, "approve"]] as const) {
    assert.equal((await stake(1, star, 20)).status, 201);
    const first = (await call<{ id: number }>(3, "POST", "/submissions", { starId: star, videoUrl: `https://youtu.be/bob${star}`, achievedAt: today })).body.id;
    await approve((await submit(star)).id);
    assert.ok(await bountyOn(star), "still waiting for the first one");
    const before = [await coins(), await balance(db, 3)];
    if (end === "reject") await call(MOD, "POST", `/submissions/${first}/reject`, {});
    else if (end === "withdraw") assert.equal((await call(3, "DELETE", `/submissions/${first}`)).status, 204);
    else await approve(first);
    assert.equal(await bountyOn(star), undefined);
    assert.deepEqual([(await coins()) - before[0]!, (await balance(db, 3)) - before[1]!], end === "approve" ? [0, 30] : [20, 0]);
  }
});

test("unclaimed bounties are refunded once, and so is an archived star's", async () => {
  await give(2, 100);
  await give(3, 100);
  await stake(2, 10, 30);
  await stake(3, 10, 40);
  await stake(3, 11, 20);
  await client.execute("update bounties set ends_at = '2026-01-01T00:00:00.000Z', starts_at = '2025-11-01T00:00:00.000Z' where star_id = 10");
  await closeDueBounties(db);
  await closeDueBounties(db);
  assert.deepEqual([await coins(), await balance(db, 3)], [100, 80]);
  assert.equal((await call(MOD, "POST", "/mod/stars/11/archive")).status, 200);
  assert.equal(await balance(db, 3), 100);
  assert.equal((await client.execute("select count(*) as n from bounties where closed_at is null and source = 'player'")).rows[0]!.n, 0);
  assert.equal((await client.execute("select sum(coins) as n from rewards where kind in ('stake', 'refund')")).rows[0]!.n, 0);
});

test("the site keeps one bounty per tier range, on stars cleared once", async () => {
  // Star i has tier (i - 1) % 21 + 1; leave stars 1-21 with one clear each.
  await client.execute("delete from records where star_id <= 21 and player_id = 4");
  await topUpBounties(db);
  await topUpBounties(db);
  const rows = (await client.execute("select star_id, tier, pot, source from bounties order by tier")).rows;
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => Number(r.star_id) <= 21 && r.source === "site"));
  assert.deepEqual(rows.slice(0, 3).map((r) => r.pot), [40, 60, 80]);
  // A claimed one isn't replaced before next Monday, but is then.
  const easy = Number(rows[0]!.star_id);
  await approve((await submit(easy)).id);
  await topUpBounties(db);
  assert.equal((await board()).open.length, 4);
  await topUpBounties(db, Date.now() + 7 * 86_400_000);
  await client.execute("delete from computed_cache");
  assert.equal((await board()).open.length, 5);
});

test("a full hack that wins every bounty and a pack stays under 50 statements", async () => {
  await noOldClears();
  await client.execute("update stars set archived_at = '2026-01-01' where id > 78");
  await give(3, 500);
  for (let s = 1; s <= 12; s++) assert.equal((await stake(3, s, 10)).status, 201);
  await client.execute("insert into records (star_id, player_id, status) values (1, 2, 'approved')");
  await publishPack(3, [1, 2, 3], true);
  const plan = (await call<{ spotCheck: number[]; stars: { star: { id: number } }[] }>(PLAYER, "GET", "/submissions/hack/1")).body;
  const links = plan.stars.map((s) => ({ starId: s.star.id, videoUrl: `https://youtu.be/run?t=${s.star.id}` }));
  const sub = await call<{ id: number }>(PLAYER, "POST", "/submissions/hack", { hackId: 1, videoUrls: ["https://youtu.be/run"], links, spotCheck: plan.spotCheck, achievedAt: today });
  statements = 0;
  await approve(sub.body.id);
  assert.ok(statements < 50, `${statements} statements`);
  assert.equal(await coins(), 50 + 5 + 21 * 10 + 30 + 120);
});

test("the nightly jobs and the slowest board load stay under 50 statements", async () => {
  await client.execute("delete from records where star_id <= 21 and player_id = 4");
  statements = 0;
  let lookups = 0;
  const ask = globalThis.fetch;
  globalThis.fetch = async () => (lookups++, new Response("{}"));
  await nightly(db);
  globalThis.fetch = ask;
  assert.ok(statements + lookups < 50, `${statements} statements, ${lookups} lookups`);
  assert.equal((await client.execute("select count(distinct day) as n from guess_rounds")).rows[0]!.n, 3);
  statements = 0;
  await nightlyLater(db);
  assert.ok(statements < 50, `${statements} statements`);

  await give(3, 100);
  for (const s of [30, 31, 32]) await stake(3, s, 10);
  await client.execute("update bounties set ends_at = '2026-01-01T00:00:00.000Z' where source = 'player'");
  await client.execute("delete from bounties where source = 'site'");
  statements = 0;
  await board();
  assert.ok(statements < 50, `${statements} statements`);
  assert.equal(await balance(db, 3), 100);
});

// ---------- first steps ----------

/** Stars 91–98 are off the list and make up First Steps, in that order. Ann starts with nothing on the list. */
async function starterStars() {
  await noOldClears();
  await client.execute("update stars set archived_at = '2026-01-01' where id between 91 and 99");
  const set = await call(MOD, "PUT", "/mod/games/first-steps", { stars: Array.from({ length: 8 }, (_, i) => ({ starId: 91 + i, howTo: i === 0 ? "Course 1" : null })) });
  assert.equal(set.status, 200, JSON.stringify(set.body));
}
const stepsPaid = async () =>
  (await client.execute(`select key from rewards where user_id = ${PLAYER} and kind = 'steps' and revoked_at is null order by id`)).rows.map((r) => String(r.key).slice(6)).sort();
const mySteps = async () => (await call<MyFirstSteps>(PLAYER, "GET", "/games/first-steps/me")).body;
const badges = async () => (await call<Badge[]>(PLAYER, "GET", "/games/players/1/badges")).body.map((b) => b.key);

test("mods set the starter stars, and each change can be reverted", async () => {
  await starterStars();
  const list = (await call<StarterStar[]>(PLAYER, "GET", "/games/first-steps")).body;
  assert.deepEqual(list.map((s) => s.id), [91, 92, 93, 94, 95, 96, 97, 98]);
  assert.equal(list[0]!.howTo, "Course 1");
  assert.equal(list[0]!.archived, true);
  assert.deepEqual(list[0]!.downloads, [{ name: "H", url: "https://example.com" }]);
  assert.equal(list[0]!.videoUrl, "https://youtu.be/a90");

  // Two swap places and one goes; the ones that stay put aren't logged.
  const logged = async () => Number((await client.execute("select count(*) as n from audit_log where action = 'star.update'")).rows[0]!.n);
  const before = await logged();
  const next = [92, 91, 93, 94, 95, 96, 97].map((starId) => ({ starId, howTo: starId === 91 ? "Course 1" : null }));
  assert.equal((await call(MOD, "PUT", "/mod/games/first-steps", { stars: next })).status, 200);
  assert.equal((await logged()) - before, 3);
  assert.deepEqual((await call<StarterStar[]>(PLAYER, "GET", "/games/first-steps")).body.map((s) => s.id), [92, 91, 93, 94, 95, 96, 97]);
  const entry = (await client.execute("select id from audit_log where entity_id = 98 order by id desc limit 1")).rows[0]!.id;
  assert.equal((await call(MOD, "POST", `/mod/audit/${entry}/revert`)).status, 200);
  assert.equal((await call<StarterStar[]>(PLAYER, "GET", "/games/first-steps")).body.length, 8);

  for (const bad of [[{ starId: 1 }, { starId: 1 }], [{ starId: 9999 }], [null], Array.from({ length: 21 }, (_, i) => ({ starId: i + 1 }))])
    assert.ok([400, 404].includes((await call(MOD, "PUT", "/mod/games/first-steps", { stars: bad })).status));
  assert.equal((await call(PLAYER, "PUT", "/mod/games/first-steps", { stars: [] })).status, 403);

  statements = 0;
  assert.equal((await call(MOD, "PUT", "/mod/games/first-steps", { stars: Array.from({ length: 20 }, (_, i) => ({ starId: i + 1, howTo: "x" })) })).status, 200);
  assert.ok(statements < 50, `${statements} statements`);
});

test("a starter star can be submitted without counting on the list, other archived stars can't", async () => {
  await starterStars();
  assert.equal((await submit(99)).status, 404);
  const vote = { lowerStarId: null, upperStarId: null, pickedTier: 1 };
  const { id } = await submit(91, { vote });
  assert.deepEqual((await mySteps()).pending, [91]);
  await approve(id);
  assert.equal((await client.execute("select count(*) as n from tier_votes")).rows[0]!.n, 0);
  assert.deepEqual(await mySteps(), { starters: [91], pending: [], listed: false, voted: false } satisfies MyFirstSteps);
  const page = (await call<PlayerDetail>(null, "GET", "/players/ann")).body;
  assert.equal(page.rank, null);
  assert.deepEqual(page.records, []);
  assert.deepEqual(page.starters.map((s) => s.id), [91]);
  assert.equal((await call<{ player: { id: number } }[]>(null, "GET", "/leaderboard")).body.some((e) => e.player.id === 1), false);
  const star = (await call<StarDetail>(null, "GET", "/stars/s91")).body;
  assert.deepEqual([star.starter, star.archived, star.howTo, star.records.length], [true, true, "Course 1", 3]);
  assert.equal(await coins(), 10 + 20);

  await client.execute("update users set role = 'user' where id = 2");
  assert.equal((await submit(92)).status, 404); // closed with the rest of the games
});

test("the whole path pays once per step, gives the badge, and is taken back with a clear", async () => {
  await starterStars();
  const records: number[] = [];
  for (const s of [91, 92, 93, 94, 95]) records.push(await approve((await submit(s)).id));
  assert.deepEqual(await stepsPaid(), ["one", "three"]);
  records.push(await approve((await submit(96)).id));
  assert.deepEqual(await stepsPaid(), ["one", "six", "three"]);

  // Clear 1 is the first one on the list; 2 isn't.
  const first = await approve((await submit(1)).id);
  await approve((await submit(2)).id);
  assert.deepEqual(await stepsPaid(), ["listed", "one", "six", "three"]);
  const feed = (await call<ActivityItem[]>(null, "GET", "/activity")).body.filter((a) => a.kind === "clear");
  assert.deepEqual(feed.map((a) => [a.star.slug, a.debut]), [["s2", false], ["s1", true]]);
  assert.deepEqual(await badges(), []);

  const voted = await call(PLAYER, "PUT", "/stars/1/my-vote", { lowerStarId: null, upperStarId: null, pickedTier: 1 });
  assert.equal(voted.status, 200, JSON.stringify(voted.body));
  assert.deepEqual(await stepsPaid(), ["finish", "listed", "one", "six", "three", "voted"]);
  assert.deepEqual(await badges(), ["first-steps"]);
  const total = async () => Number((await client.execute("select sum(coins) as n from rewards where kind = 'steps' and revoked_at is null")).rows[0]!.n);
  assert.equal(await total(), 5 * 20 + 100);

  // Without a starter clear it's five again; without the listed one, not on the list by that clear.
  assert.equal((await call(MOD, "DELETE", `/mod/records/${records[5]}`)).status, 204);
  assert.deepEqual(await stepsPaid(), ["listed", "one", "three", "voted"]);
  assert.deepEqual(await badges(), []);
  await approve((await submit(97)).id);
  assert.equal(await total(), 5 * 20 + 100);
  assert.deepEqual(await badges(), ["first-steps"]);
  await call(MOD, "DELETE", `/mod/records/${first}`);
  assert.deepEqual(await stepsPaid(), ["one", "six", "three"]);
});

test("first steps pays nothing for undated clears, or for the list to someone who was on it before", async () => {
  await starterStars();
  await approve((await submit(91, { achievedAt: null })).id);
  assert.deepEqual(await stepsPaid(), []);
  assert.deepEqual((await mySteps()).starters, [91]);

  await client.execute("insert into records (star_id, player_id, status, created_at) values (50, 1, 'approved', '2026-12-01 10:00:00')");
  await approve((await submit(92)).id);
  await approve((await submit(1)).id);
  assert.deepEqual(await stepsPaid(), ["one"]);
});

// ---------- the coin shop ----------

const shop = async (as = PLAYER) => (await call<MyShop>(as, "GET", "/games/shop/me")).body;
const buy = (item: string, as = PLAYER) => call<{ error?: string }>(as, "POST", "/games/shop/buy", { item });
const wear = (look: Record<string, unknown>, as = PLAYER) => call<{ error?: string }>(as, "PUT", "/games/shop/look", look);
const looksNow = async () => (await call<Looks>(3, "GET", "/games/looks")).body;

test("a cap is bought once, worn, and seen by others", async () => {
  await give(PLAYER, 500);
  assert.equal((await wear({ cap: "wing" })).status, 403);
  assert.equal((await buy("cap-metal")).status, 409); // too dear
  assert.equal((await buy("cap-wing")).status, 201);
  assert.equal((await buy("cap-wing")).status, 409);
  assert.equal(await coins(), 200);
  assert.deepEqual(await looksNow(), {});
  assert.equal((await wear({ cap: "wing" })).status, 200);
  assert.equal((await looksNow()).ann!.cap, "wing");
  assert.equal((await wear({ cap: "crown" })).status, 403);
  assert.equal((await wear({ cap: "nope" })).status, 400);
  await client.execute("update players set banned_at = '2027-01-01' where id = 1");
  await client.execute("delete from computed_cache");
  assert.deepEqual(await looksNow(), {});
  assert.equal((await buy("title")).status, 403);
});

test("earned caps can be worn without buying them", async () => {
  await client.execute("insert into badges (user_id, key, season) values (2, 'season-1', '2027-Q1')");
  assert.deepEqual((await shop()).earned, ["crown"]);
  assert.equal((await wear({ cap: "crown" })).status, 200);
  assert.equal((await looksNow()).ann!.cap, "crown");
});

test("titles: bought, filtered, and removed or blocked by a mod", async () => {
  await give(PLAYER, 500);
  assert.equal((await wear({ title: "Hello" })).status, 403);
  await buy("title");
  assert.match((await wear({ title: "sieg heil" })).body.error!, /isn't allowed/);
  assert.equal((await wear({ title: "x".repeat(41) })).status, 400);
  assert.equal((await wear({ title: " Fucking\nlava enjoyer " })).status, 200);
  assert.equal((await looksNow()).ann!.title, "Fucking lava enjoyer");
  assert.equal((await call(PLAYER, "GET", "/mod/games/titles")).status, 403);
  assert.equal((await call<TitleForReview[]>(MOD, "GET", "/mod/games/titles")).body[0]!.title, "Fucking lava enjoyer");
  assert.equal((await call(MOD, "POST", `/mod/games/titles/${PLAYER}`, { action: "remove" })).status, 200);
  assert.deepEqual(await looksNow(), {});
  assert.equal((await wear({ title: "Back" })).status, 200);
  await call(MOD, "POST", `/mod/games/titles/${PLAYER}`, { action: "block" });
  assert.equal((await wear({ title: "Again" })).status, 403);
  assert.equal((await shop()).titleBlocked, true);
  await call(MOD, "POST", `/mod/games/titles/${PLAYER}`, { action: "unblock" });
  assert.equal((await wear({ title: "Again" })).status, 200);
  assert.equal((await client.execute("select count(*) as n from audit_log where action like 'title.%'")).rows[0]!.n, 3);
});

test("a backdrop has to be a level picture", async () => {
  await give(PLAYER, 500);
  await buy("backdrop");
  await client.executeMultiple(`
    insert or replace into images (id, key, content_type, bytes) values (1, 'a.webp', 'image/webp', 1), (2, 'b.webp', 'image/webp', 1);
    insert or replace into level_headers (level, image_id, focus_x, focus_y) values ('x', 1, 20, 30);
  `);
  assert.equal((await wear({ backdropImageId: 2 })).status, 404);
  assert.equal((await wear({ backdropImageId: 1 })).status, 200);
  assert.deepEqual([(await looksNow()).ann!.backdrop!.imageId, (await looksNow()).ann!.backdrop!.focusX], [1, 20]);
  assert.equal((await wear({ backdropImageId: null })).status, 200);
  assert.deepEqual(await looksNow(), {});
});

// ---------- Bowser ----------

const month = monthOf(today);
const boss = async () => (await call<BossBoard>(null, "GET", "/games/boss").then(async (r) => (r.status === 200 ? r : call<BossBoard>(3, "GET", "/games/boss")))).body;
const bossPay = async () => (await client.execute("select user_id, key, coins, points from rewards where kind = 'boss' and revoked_at is null order by key, user_id")).rows.map((r) => `${r.user_id} ${String(r.key).split(":")[2]} ${r.coins}/${r.points}`);

test("fresh clears hit Bowser, old ones don't, and removing one takes its points back", async () => {
  assert.deepEqual([(await boss()).hp, (await boss()).damage], [2000, 0]);
  await approve((await submit(1, { achievedAt: null })).id);
  assert.equal((await boss()).damage, 0);
  const record = await approve((await submit(12)).id); // tier 12, at a level of about 19
  const one = await boss();
  assert.deepEqual([one.players, one.hits.length, one.hits[0]!.star.id], [1, 1, 12]);
  assert.ok(one.damage > 25 && one.damage < 100, String(one.damage));
  assert.deepEqual(await bossPay(), ["2 hit 0/10"]);
  assert.equal((await games()).season.points, 10);
  const second = await approve((await submit(13)).id);
  assert.equal((await call(MOD, "DELETE", `/mod/records/${record}`)).status, 204);
  await boss();
  assert.deepEqual(await bossPay(), ["2 hit 0/10"]); // the other clear still hits
  await call(MOD, "DELETE", `/mod/records/${second}`);
  await boss();
  assert.deepEqual(await bossPay(), []);
});

test("beating the weekly star again hits for half, and a first clear for 100", async () => {
  await fixEvents();
  await client.execute("insert into records (star_id, player_id, status, created_at) values (2, 1, 'approved', '2020-01-01')");
  await client.execute("update records set created_at = '2020-01-01'");
  await approve((await submit(2)).id);
  const hit = (await boss()).hits[0]!;
  assert.ok(hit.repeat);
  assert.equal(hit.damage, 13); // half of the least a hit can do
  await noOldClears();
  await client.execute("delete from records where player_id = 1");
  await approve((await submit(21)).id);
  assert.equal((await boss()).hits.find((h) => h.star.id === 21)!.damage, 100);
});

test("Bowser falls once, and pays only those who hit him before that", async () => {
  await approve((await submit(12)).id);
  await boss();
  assert.equal((await call(PLAYER, "PUT", "/mod/games/boss", { hp: 100 })).status, 403);
  // One player can do at most a quarter, so it takes four.
  await client.executeMultiple(`
    insert into users (id, display_name, role, player_id) values (4, 'Old', 'beta', 3), (5, 'Older', 'beta', 4);
    delete from records where player_id in (3, 4);
    insert into records (star_id, player_id, achieved_at, status) values (20, 2, '${today}', 'approved'), (20, 3, '${today}', 'approved'), (20, 4, '${today}', 'approved');
  `);
  assert.equal((await call(MOD, "PUT", "/mod/games/boss", { hp: 100 })).status, 200);
  const beaten = await boss();
  assert.ok(beaten.defeatedAt);
  assert.equal(beaten.damage, 100);
  assert.deepEqual((await bossPay()).filter((r) => r.includes("win")), ["2 win 50/10", "3 win 50/10", "4 win 50/10", "5 win 50/10"]);
  assert.deepEqual((await call<Badge[]>(PLAYER, "GET", "/games/players/1/badges")).body, [{ key: "bowser", season: month }]);
  assert.deepEqual((await shop()).earned, ["key"]);
  // Someone who turns up afterwards gets the points for playing, not the prize.
  await client.execute("delete from rewards where user_id = 2 and kind = 'boss'");
  await client.execute(`update boss_fights set defeated_at = '2026-12-01T00:00:00.000Z'`);
  await client.execute("delete from computed_cache");
  await boss();
  assert.deepEqual((await bossPay()).filter((r) => r.startsWith("2 ")), ["2 hit 0/10"]);
});

// ---------- bingo ----------

const card = async (squares: BingoSquare[]) => {
  await client.execute("delete from bingo_cards");
  await client.execute({ sql: "insert into bingo_cards (month, level, squares) values (?, 'easy', ?)", args: [month, JSON.stringify(squares)] });
  await client.execute("delete from computed_cache");
};
const bingoPay = async () => (await client.execute("select key, coins, points from rewards where kind = 'bingo' and user_id = 2 and revoked_at is null order by key")).rows.map((r) => `${String(r.key).split(":").slice(2).join(":")} ${r.coins}/${r.points}`);
const filled = (first: BingoSquare[]): BingoSquare[] => Array.from({ length: 25 }, (_, i) => first[i] ?? (i === 12 ? { type: "free" } : { type: "guessDays", n: 99 }));

test("cards appear by themselves and tick from clears, votes and coins", async () => {
  const fresh = (await call<BingoMonth>(3, "GET", "/games/bingo")).body;
  assert.deepEqual(fresh.cards.map((x) => [x.level, x.squares.length]), [["easy", 25], ["medium", 25], ["hard", 25]]);
  assert.deepEqual((await call<BingoMonth>(3, "GET", "/games/bingo")).body, fresh);

  await card(filled([{ type: "tier", n: 3 }, { type: "clears", n: 2 }, { type: "stake" }, { type: "votes", n: 1 }, { type: "boss" }]));
  await give(PLAYER, 50);
  await stake(PLAYER, 60, 10);
  const record = await approve((await submit(3)).id);
  assert.equal((await call(PLAYER, "PUT", "/stars/3/my-vote", { pickedTier: 3, lowerStarId: null, upperStarId: null })).status, 200);
  const mine = (await call<MyBingo>(PLAYER, "GET", "/games/bingo/me")).body;
  assert.deepEqual(Object.keys(mine.easy), ["0", "2", "3", "4", "12"]);
  assert.deepEqual([mine.easy[0]![0]!.id, mine.easy[2]], [3, []]);
  assert.deepEqual(await bingoPay(), []);
  await approve((await submit(24)).id); // tier 3 too
  assert.equal((await call<BingoMonth>(3, "GET", "/games/bingo")).body.cards[0]!.players[0]!.lines, 1);
  assert.deepEqual(await bingoPay(), ["easy:row1 10/5"]);
  // Without the first clear there are too few for the second square.
  await call(MOD, "DELETE", `/mod/records/${record}`);
  await games();
  assert.deepEqual(await bingoPay(), []);
});

test("a full card pays once, with its lines, and gives a badge", async () => {
  await card(Array.from({ length: 25 }, (_, i) => (i === 12 ? { type: "free" as const } : { type: "boss" as const })));
  await approve((await submit(2)).id);
  await games();
  await client.execute("delete from computed_cache");
  await games();
  const pay = await bingoPay();
  assert.equal(pay.length, 13);
  assert.ok(pay.includes("easy:full 100/50"));
  assert.ok((await call<Badge[]>(PLAYER, "GET", "/games/players/1/badges")).body.some((b) => b.key === "bingo" && b.season === month));
});

test("mods can swap squares before a month starts, not after", async () => {
  await client.execute("delete from bingo_cards");
  const next = addMonths(month, 1);
  const { ensureCards } = await import("../src/games/monthly");
  await ensureCards(db, addDays(`${next}-01`, -3));
  const before = (await call<BingoCardForReview[]>(MOD, "GET", "/mod/games/bingo")).body;
  assert.equal(before.length, 3);
  assert.equal((await call(MOD, "POST", `/mod/games/bingo/${next}/easy/0`)).status, 200);
  const after = (await call<BingoCardForReview[]>(MOD, "GET", "/mod/games/bingo")).body;
  assert.notDeepEqual(after.find((x) => x.level === "easy")!.squares[0], before.find((x) => x.level === "easy")!.squares[0]);
  assert.equal((await call(MOD, "POST", `/mod/games/bingo/${next}/easy/12`)).status, 404);
  assert.equal((await call(MOD, "POST", `/mod/games/bingo/${month}/easy/0`)).status, 409);
});

// ---------- duels ----------

/** Ann has cleared 1–10 and Bob 11–20, so each has ten stars to set the other. */
async function duelists() {
  await noOldClears();
  await client.executeMultiple(`
    delete from duels;
    insert into records (star_id, player_id, status, created_at) select id, 1, 'approved', '2020-01-01' from stars where id <= 10;
    insert into records (star_id, player_id, status, created_at) select id, 2, 'approved', '2020-01-01' from stars where id between 11 and 20;
  `);
}
const BOB = 3;
const challenge = (extra: Record<string, unknown> = {}) => call<{ id: number; error?: string }>(PLAYER, "POST", "/games/duels", { opponent: "bob", tierMin: 1, tierMax: 21, letters: 3, roundDays: 3, ...extra });
const duel = async (id: number, as: number | null = PLAYER) => (await call<DuelDetail>(as, "GET", `/games/duels/${id}`)).body;
const act = (as: number, id: number, action: string, body: unknown = {}) => call<{ error?: string }>(as, "POST", `/games/duels/${id}/${action}`, body);
const pastDeadline = (id: number) => client.execute(`update duels set play_by = case when play_by is null then null else '2026-12-01T00:00:00.000Z' end, pick_by = '2026-12-01T00:00:00.000Z' where id = ${id}`);
async function submitAs(as: number, starId: number) {
  const r = await call<{ id: number }>(as, "POST", "/submissions", { starId, videoUrl: `https://youtu.be/d${video++}`, achievedAt: today });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
}

test("a challenge needs enough stars, room and a different player, and can be declined", async () => {
  await duelists();
  assert.equal((await challenge({ opponent: "ann" })).status, 400);
  assert.equal((await challenge({ opponent: "older" })).status, 404); // no account
  assert.match((await challenge({ tierMax: 10 })).body.error!, /at least 3 stars/);
  const { id } = (await challenge()).body;
  assert.equal((await challenge()).status, 409);
  assert.equal((await act(PLAYER, id, "accept")).status, 403);
  assert.equal((await call<{ count: number }>(BOB, "GET", "/games/duels/turns")).body.count, 1);
  assert.equal((await call<{ count: number }>(PLAYER, "GET", "/games/duels/turns")).body.count, 0);
  assert.equal((await act(BOB, id, "decline")).status, 200);
  const next = (await challenge()).body.id;
  await client.execute(`update duels set created_at = '2026-12-01T00:00:00.000Z' where id = ${next}`);
  assert.equal((await duel(next)).status, "expired");
});

test("a whole duel: secret picks, a hit, a rejection, a time-out and a win", async () => {
  await duelists();
  const { id } = (await challenge()).body;
  await act(BOB, id, "accept");
  assert.equal((await act(PLAYER, id, "pick", { starId: 11 })).status, 400); // Bob's own
  assert.equal((await act(PLAYER, id, "pick", { starId: 1 })).status, 200);
  assert.equal((await act(PLAYER, id, "pick", { starId: 2 })).status, 409);
  assert.deepEqual((await duel(id, BOB)).rounds, []); // Bob can't see it yet
  assert.equal((await duel(id, BOB)).turn, "pick");
  assert.equal((await duel(id, BOB)).options.length, 10);
  await act(BOB, id, "pick", { starId: 11 });
  let now = await duel(id);
  assert.deepEqual([now.rounds[0]!.challenger!.star!.id, now.rounds[0]!.opponent!.star!.id, now.turn], [11, 1, "play"]);

  // Ann clears hers. Bob's is still waiting at the deadline, then rejected: a letter.
  await approve(await submitAs(PLAYER, 11));
  const bobs = await submitAs(BOB, 1);
  assert.equal((await duel(id)).rounds[0]!.challenger!.result, "hit");
  await client.execute(`update duel_picks set created_at = '2026-12-01T00:00:00.000Z'`);
  await client.execute(`update submissions set created_at = '2026-12-30 00:00:00' where id = ${bobs}`);
  await client.execute(`update duels set play_by = '2026-12-30T12:00:00.000Z' where id = ${id}`);
  now = await duel(id);
  assert.deepEqual([now.round, now.rounds[0]!.opponent!.result, now.rounds[0]!.opponent!.waiting], [1, null, true]);
  await call(MOD, "POST", `/submissions/${bobs}/reject`, { reason: "no" });
  now = await duel(id);
  assert.deepEqual([now.round, now.opponent.misses, now.turn], [2, 1, "pick"]);

  // Nobody picks: the site does. Then nobody clears anything but Ann.
  await pastDeadline(id);
  now = await duel(id);
  assert.ok(now.rounds[0]!.challenger!.pickedBySite && now.rounds[0]!.challenger!.star!.id > 11);
  await approve(await submitAs(PLAYER, now.rounds[0]!.challenger!.star!.id));
  await pastDeadline(id);
  assert.equal((await duel(id)).opponent.misses, 2);
  await pastDeadline(id);
  now = await duel(id);
  await approve(await submitAs(PLAYER, now.rounds[0]!.challenger!.star!.id));
  await pastDeadline(id);
  now = await duel(id);
  assert.deepEqual([now.status, now.winner, now.opponent.misses, now.turn], ["done", "challenger", 3, null]);
  const paid = (await client.execute("select user_id, coins, points from rewards where kind = 'duel' order by user_id")).rows.map((r) => [r.user_id, r.coins, r.points]);
  assert.deepEqual(paid, [[2, 30, 10], [3, 10, 0]]);
  assert.equal((await duel(id, null)).status ?? "hidden", FEATURES.games === "everyone" ? "done" : "hidden");
});

test("giving up before a round is played pays nobody, and level players go on", async () => {
  await duelists();
  const { id } = (await challenge()).body;
  await act(BOB, id, "accept");
  assert.equal((await act(BOB, id, "give-up")).status, 200);
  assert.deepEqual([(await duel(id)).winner, (await client.execute("select count(*) as n from rewards where kind = 'duel'")).rows[0]!.n], ["challenger", 0]);
  const again = (await challenge()).body.id;
  await act(BOB, again, "accept");
  for (let i = 0; i < 6; i++) {
    await pastDeadline(again);
    await duel(again);
  }
  const level = await duel(again);
  assert.deepEqual([level.status, level.challenger.misses, level.opponent.misses], ["active", 3, 3]);
});

test("the monthly games and duels stay under 50 statements a request", async () => {
  await duelists();
  await client.execute("delete from computed_cache");
  for (const path of ["/games/me", "/games/boss", "/games/shop/me", "/games/season"]) {
    await client.execute("delete from computed_cache");
    await client.execute("delete from bingo_cards");
    await client.execute("delete from boss_fights");
    statements = 0;
    assert.equal((await call(PLAYER, "GET", path)).status, 200);
    assert.ok(statements < 50, `${path}: ${statements} statements`);
  }
  for (const [slug, player, user] of [["c1", 11, 11], ["c2", 12, 12], ["c3", 13, 13]] as const)
    await client.executeMultiple(`
      insert into players (id, slug, display_name) values (${player}, '${slug}', '${slug}');
      insert into users (id, display_name, role, player_id) values (${user}, '${slug}', 'beta', ${player});
      insert into records (star_id, player_id, status) select id, ${player}, 'approved' from stars where id between 21 and 40;
      insert into duels (challenger_id, opponent_id, status, tier_min, tier_max, letters, round_days, round, pick_by, created_at)
        values (2, ${user}, 'active', 1, 21, 3, 3, 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');`);
  statements = 0;
  assert.equal((await call<DuelList>(PLAYER, "GET", "/games/duels")).body.mine.length, 3);
  assert.ok(statements < 50, `duels: ${statements} statements`);
});

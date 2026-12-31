// The two monthly games, Bowser and bingo (docs/GAMES.md, items 11 and 12). Both are worked out from
// what players did in the month, so they're loaded, settled and stored together.
import {
  addDays, addMonths, BINGO_LEVELS, bingoLines, bingoTicks, bossDamage, bossHp, canUse, countHits, GAMES, inMonth, makeCard, monthDays, monthOf, parseUtc, seasonOf,
  skillLevel, soloHacks, utcDay,
  type BingoActivity, type BingoMonth, type BingoStar, type BossBoard, type BossFight, type MyBingo,
} from "@kaizo/shared";
import { and, count, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { cached } from "../cache";
import type { Db } from "../db/client";
import { bingoCards, bossFights, guesses, players, records, rewards, starHacks, starPacks, starPackStars, stars, submissions, tierVotes, users } from "../db/schema";
import { nowIso } from "../http";
import { pay, type Owed } from "./wallet";

export interface Monthly {
  boss: BossBoard;
  bingo: BingoMonth;
  /** Everyone's ticks this month, by account. Never leaves the API whole. */
  ticks: Record<number, MyBingo>;
}

/**
 * Both games as they stand, after paying whatever is owed. Every route that shows coins or points
 * calls this first; it does the work once after each change and is stored until the next one.
 */
export const monthly = (c: Context<AppEnv>): Promise<Monthly> => cached(c, `monthly:${utcDay(Date.now())}`, () => settleMonthly(c.var.db), "games");

const iso = (at: string) => new Date(parseUtc(at)).toISOString();
const winKey = (month: string) => `boss:${month}:win`;

export async function settleMonthly(db: Db, now = Date.now()): Promise<Monthly> {
  const today = utcDay(now);
  const month = monthOf(today);
  const cards = await ensureCards(db, today);
  const data = await load(db, month);
  const inTime = (m: string) => (x: { achievedAt: string | null; at: string }) => inMonth(m, x.achievedAt, x.at, today);
  const owed: Owed[] = [];
  const seasonFor = (m: string) => seasonOf(monthDays(m).from);

  // ---------- Bowser ----------
  const rawHits = (m: string) => [
    ...data.clears.filter(inTime(m)).map((x) => {
      const own = data.clearsOf.get(x.userId)!;
      // A full hack's clears are scored against the level from before all of them.
      const first = Math.min(...own.filter((y) => y.group === x.group).map((y) => y.recordId));
      const level = skillLevel(own.filter((y) => y.recordId < first).map((y) => y.star.tier));
      return { userId: x.userId, group: x.group, at: x.at, star: x.star, damage: bossDamage(x.star.tier, level), repeat: false };
    }),
    ...data.repeats
      .filter((r) => monthOf(r.day) === m)
      .map((r) => {
        const level = skillLevel((data.clearsOf.get(r.userId) ?? []).filter((y) => y.at < r.at).map((y) => y.star.tier));
        return { userId: r.userId, group: r.group, at: r.at, star: r.star, damage: Math.round(bossDamage(r.star.tier, level) * GAMES.boss.repeatFactor), repeat: true };
      }),
  ];
  const fights = new Map(data.fights.map((f) => [f.month, { ...f, hits: countHits(rawHits(f.month), f.hp) }]));
  const total = (m: string) => fights.get(m)!.hits.reduce((sum, h) => sum + h.damage, 0);
  if (!fights.has(month)) {
    const before = [...fights.keys()].filter((m) => m < month).sort().reverse();
    const hp = bossHp(before.map(total));
    await db.insert(bossFights).values({ month, hp }).onConflictDoNothing();
    fights.set(month, { month, hp, defeatedAt: null, hits: countHits(rawHits(month), hp) });
  }
  for (const m of [addMonths(month, -1), month]) {
    const fight = fights.get(m);
    if (!fight) continue;
    if (!fight.defeatedAt && total(m) >= fight.hp) {
      // A clear approved in the first days of the next month can still be the one that beats him.
      fight.defeatedAt = nowIso();
      await db.update(bossFights).set({ defeatedAt: fight.defeatedAt }).where(and(eq(bossFights.month, m), isNull(bossFights.defeatedAt)));
    }
    for (const userId of new Set(fight.hits.map((h) => h.userId))) {
      const own = fight.hits.filter((h) => h.userId === userId);
      const season = seasonFor(m);
      const reward = (key: string, hits: typeof own, r: { coins?: number; points: number }) =>
        owed.push({ userId, key, kind: "boss", ...r, season, note: { month: m, records: recordsOf(data, userId, hits.filter((h) => !h.repeat).map((h) => h.star.id)) } });
      reward(`boss:${m}:hit`, own, GAMES.rewards.boss.hit);
      // Only those who hit him before he fell helped, whenever a mod got round to approving it.
      const helped = own.filter((h) => fight.defeatedAt && h.at <= fight.defeatedAt);
      if (helped.length) reward(winKey(m), helped, GAMES.rewards.boss.win);
    }
  }

  // ---------- bingo ----------
  const solo = soloHacks(data.hacksOf);
  const ticks: Monthly["ticks"] = {};
  const lined: { level: string; userId: number; lines: number; ticks: number }[] = [];
  for (const m of [addMonths(month, -1), month])
    for (const user of data.users) {
      const did = activity(data, user.id, m, inTime(m));
      for (const card of cards.filter((x) => x.month === m)) {
        const ticked = bingoTicks(card.level, card.squares, did, solo);
        const lines = bingoLines(ticked);
        const rule = GAMES.rewards.bingo;
        const reward = (key: string, squares: number[], r: { coins: number; points: number }) =>
          owed.push({
            userId: user.id, key: `bingo:${m}:${card.level}:${key}`, kind: "bingo", ...r, season: seasonFor(m),
            note: { month: m, level: card.level, records: recordsOf(data, user.id, squares.flatMap((i) => ticked.get(i)!)) },
          });
        for (const l of lines) reward(l.key, l.squares, rule.line[card.level]);
        if (ticked.size === card.squares.length) reward("full", [...ticked.keys()], rule.full);
        if (m !== month) continue;
        if (lines.length) lined.push({ level: card.level, userId: user.id, lines: lines.length, ticks: ticked.size });
        const mine = (ticks[user.id] ??= { easy: {}, medium: {}, hard: {} });
        for (const [i, by] of ticked) mine[card.level][i] = by.map((id) => ref(data.starById.get(id)!));
      }
    }

  const paid = new Set(data.rewards.filter((r) => !r.revokedAt).map((r) => `${r.userId}|${r.key}`));
  await pay(db, owed.filter((o) => !paid.has(`${o.userId}|${o.key}`)));

  const playerOf = new Map(data.users.map((u) => [u.id, { slug: u.slug, displayName: u.displayName }]));
  const summary = (m: string): BossFight => {
    const f = fights.get(m)!;
    return { month: m, hp: f.hp, damage: total(m), players: new Set(f.hits.map((h) => h.userId)).size, defeatedAt: f.defeatedAt };
  };
  return {
    boss: {
      ...summary(month),
      until: monthDays(month).until,
      hits: fights
        .get(month)!
        .hits.map((h) => ({ player: playerOf.get(h.userId)!, star: ref(h.star), damage: h.damage, at: h.at, repeat: h.repeat }))
        .reverse()
        .slice(0, 50),
      past: [...fights.keys()].filter((m) => m < month).sort().reverse().map(summary),
    },
    bingo: {
      month,
      until: monthDays(month).until,
      cards: BINGO_LEVELS.map((level) => ({
        level,
        squares: cards.find((x) => x.month === month && x.level === level)?.squares ?? [],
        players: lined
          .filter((l) => l.level === level)
          .sort((a, b) => b.lines - a.lines || b.ticks - a.ticks)
          .map((l) => ({ player: playerOf.get(l.userId)!, lines: l.lines, ticks: l.ticks })),
      })),
    },
    ticks,
  };
}

type LoadedStar = BingoStar & { slug: string };
const ref = ({ id, slug, stage, name, tier }: LoadedStar) => ({ id, slug, stage, name, tier });
type Loaded = Awaited<ReturnType<typeof load>>;

/** A player's clears of these stars. A reward keeps them, so removing one takes it back (revoke() in settle.ts). */
const recordsOf = (data: Loaded, userId: number, starIds: number[]) => [
  ...new Set((data.clearsOf.get(userId) ?? []).filter((x) => starIds.includes(x.star.id)).map((x) => x.recordId)),
];

/** What a player did in a month, for the squares of a card. */
function activity(data: Loaded, userId: number, month: string, inTime: (x: { achievedAt: string | null; at: string }) => boolean): BingoActivity {
  const clears = (data.clearsOf.get(userId) ?? []).map((x) => ({ star: x.star, day: x.achievedAt, counts: inTime(x) }));
  const then = (at: string) => monthOf(utcDay(parseUtc(at))) === month;
  const own = data.rewards.filter((r) => r.userId === userId && !r.revokedAt);
  const event = (kind: "daily" | "weekly") => {
    const done = own.find((r) => r.kind === kind && monthOf(r.key.split(":")[1] ?? "") === month);
    // Beating it again added no clear, so then there's none to name.
    return done ? (data.clearsOf.get(userId) ?? []).filter((x) => x.recordId === done.recordId).map((x) => x.star.id) : null;
  };
  const counted = new Set(clears.filter((x) => x.counts).map((x) => x.star.id));
  const all = new Set(clears.map((x) => x.star.id));
  const days = new Map<string, number[]>();
  for (const g of data.guesses) if (g.userId === userId && monthOf(g.day) === month) days.set(g.day, [...(days.get(g.day) ?? []), g.score]);
  return {
    clears,
    guessDays: [...days.values()].filter((d) => d.length === GAMES.guess.tiers.length),
    votes: data.votes.filter((v) => v.userId === userId && then(v.createdAt)).length,
    stakes: own.filter((r) => r.kind === "stake" && then(r.createdAt)).length,
    published: data.packs.filter((p) => p.userId === userId && then(p.createdAt)).length,
    // Someone else's: anyone can make a pack of what they've just cleared.
    pack: data.packs.find((p) => p.userId !== userId && p.stars.every((s) => all.has(s)) && p.stars.some((s) => counted.has(s)))?.stars ?? null,
    daily: event("daily"),
    weekly: event("weekly"),
  };
}

/** Everything both games need, in a fixed number of statements. Only players with an account that can use games. */
async function load(db: Db, month: string) {
  const oldest = addMonths(month, -GAMES.boss.past);
  const since = addDays(monthDays(oldest < GAMES.months.first ? GAMES.months.first : oldest).from, -GAMES.slackDays);
  const lately = addDays(monthDays(monthOf(monthDays(addMonths(month, -1)).from)).from, -GAMES.slackDays);
  const [people, clearRows, subs, links, paid, guessed, votes, packRows, fights] = await Promise.all([
    db
      .select({ id: users.id, role: users.role, playerId: players.id, slug: players.slug, displayName: players.displayName })
      .from(users)
      .innerJoin(players, eq(users.playerId, players.id))
      .where(isNull(players.bannedAt)),
    db
      .select({
        recordId: records.id, playerId: records.playerId, achievedAt: records.achievedAt, createdAt: records.createdAt,
        star: { id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, tier: stars.tier, anchor: stars.isAnchor },
      })
      .from(records)
      .innerJoin(stars, eq(records.starId, stars.id))
      .where(and(sql`${records.playerId} in (select player_id from users where player_id is not null)`, eq(records.status, "approved"), isNull(stars.archivedAt)))
      .orderBy(records.id),
    db
      .select({ id: submissions.id, userId: submissions.userId, recordId: submissions.recordId, starId: submissions.starId, hackClear: submissions.hackClear, createdAt: submissions.createdAt })
      .from(submissions)
      .where(and(eq(submissions.status, "approved"), gte(submissions.createdAt, since))),
    db.select({ starId: starHacks.starId, hackId: starHacks.hackId }).from(starHacks).innerJoin(stars, eq(starHacks.starId, stars.id)).where(isNull(stars.archivedAt)),
    db
      .select({ userId: rewards.userId, key: rewards.key, kind: rewards.kind, recordId: rewards.recordId, submissionId: rewards.submissionId, createdAt: rewards.createdAt, revokedAt: rewards.revokedAt })
      .from(rewards)
      .where(and(inArray(rewards.kind, ["daily", "weekly", "stake", "boss", "bingo"]), gte(rewards.createdAt, since))),
    db.select({ userId: guesses.userId, day: guesses.day, score: guesses.score }).from(guesses).where(gte(guesses.day, lately)),
    db.select({ userId: tierVotes.userId, createdAt: tierVotes.createdAt }).from(tierVotes).where(gte(tierVotes.createdAt, lately)),
    db
      .select({ id: starPacks.id, userId: starPacks.userId, createdAt: starPacks.createdAt, starId: starPackStars.starId })
      .from(starPacks)
      .innerJoin(starPackStars, eq(starPackStars.packId, starPacks.id))
      .innerJoin(stars, eq(starPackStars.starId, stars.id))
      .where(and(eq(starPacks.status, "published"), isNull(stars.archivedAt))),
    db.select().from(bossFights).where(and(gte(bossFights.month, oldest), lte(bossFights.month, month))),
  ]);

  const allowed = people.filter((p) => canUse(p.role, "games"));
  const userOf = new Map(allowed.map((p) => [p.playerId, p.id]));
  const hacksById = new Map<number, { id: number }[]>();
  for (const { starId, hackId } of links) hacksById.set(starId, [...(hacksById.get(starId) ?? []), { id: hackId }]);

  // Which submission each clear came from: a full hack's clears are only named in its own list of stars.
  const bySub = new Map(subs.flatMap((s) => (s.recordId ? [[s.recordId, s] as const] : [])));
  const byRun = new Map(subs.flatMap((s) => (s.hackClear?.stars ?? []).filter((x) => x.approved).map((x) => [`${s.userId}|${x.starId}`, s] as const)));

  // Clears a star had before each recent one, for the squares about how many there are.
  const recent = clearRows.filter((r) => r.achievedAt && r.achievedAt >= lately);
  const others = recent.length
    ? await db
        .select({ id: records.id, starId: records.starId })
        .from(records)
        .innerJoin(players, eq(records.playerId, players.id))
        .where(and(sql`${records.starId} in (${sql.join([...new Set(recent.map((r) => r.star.id))].map((id) => sql`${id}`), sql`, `)})`, eq(records.status, "approved"), isNull(players.bannedAt)))
    : [];
  const earlier = new Map<number, number[]>();
  for (const o of others) earlier.set(o.starId, [...(earlier.get(o.starId) ?? []), o.id]);

  const clears = clearRows.flatMap((r) => {
    const userId = userOf.get(r.playerId);
    if (!userId) return [];
    const run = byRun.get(`${userId}|${r.star.id}`);
    // One that was removed and added again by hand isn't the run's any more.
    const sub = bySub.get(r.recordId) ?? (run && parseUtc(run.createdAt) <= parseUtc(r.createdAt) ? run : undefined);
    const star: LoadedStar = { ...r.star, hacks: hacksById.get(r.star.id) ?? [], clearCount: (earlier.get(r.star.id) ?? []).filter((id) => id < r.recordId).length };
    return [{ userId, recordId: r.recordId, star, achievedAt: r.achievedAt, at: iso(sub?.createdAt ?? r.createdAt), group: sub ? `s${sub.id}` : `r${r.recordId}` }];
  });
  const clearsOf = new Map<number, typeof clears>();
  for (const x of clears) clearsOf.set(x.userId, [...(clearsOf.get(x.userId) ?? []), x]);
  const starById = new Map(clears.map((x) => [x.star.id, x.star]));

  // A daily or weekly star that was beaten again: paid for, without a clear of its own.
  const subById = new Map(subs.map((s) => [s.id, s]));
  const repeats = paid.flatMap((r) => {
    const sub = r.submissionId ? subById.get(r.submissionId) : undefined;
    const star = sub?.starId ? starById.get(sub.starId) : undefined;
    if ((r.kind !== "daily" && r.kind !== "weekly") || r.recordId || r.revokedAt || !sub || !star || !clearsOf.has(r.userId)) return [];
    return [{ userId: r.userId, day: utcDay(parseUtc(sub.createdAt)), at: iso(sub.createdAt), group: `s${sub.id}`, star }];
  });

  const packs = new Map<number, { userId: number; createdAt: string; stars: number[] }>();
  for (const p of packRows) {
    const pack = packs.get(p.id) ?? { userId: p.userId, createdAt: p.createdAt, stars: [] };
    pack.stars.push(p.starId);
    packs.set(p.id, pack);
  }
  return {
    users: allowed, clears, clearsOf, starById, repeats, rewards: paid, guesses: guessed, votes, fights, packs: [...packs.values()],
    hacksOf: [...hacksById.values()].map((hacks) => ({ hacks })),
  };
}

// ---------- cards ----------

/** The list as bingo needs it, for making cards. */
export async function bingoStars(db: Db): Promise<BingoStar[]> {
  const [rows, links, clears] = await Promise.all([
    db.select({ id: stars.id, stage: stars.stage, name: stars.name, tier: stars.tier, anchor: stars.isAnchor }).from(stars).where(isNull(stars.archivedAt)),
    db.select().from(starHacks),
    db.select({ starId: records.starId, n: count() }).from(records).where(eq(records.status, "approved")).groupBy(records.starId),
  ]);
  const hacks = new Map<number, { id: number }[]>();
  for (const l of links) hacks.set(l.starId, [...(hacks.get(l.starId) ?? []), { id: l.hackId }]);
  const n = new Map(clears.map((r) => [r.starId, r.n]));
  return rows.map((s) => ({ ...s, hacks: hacks.get(s.id) ?? [], clearCount: n.get(s.id) ?? 0 }));
}

/** The cards from last month on, with any that are due made now: this month's, and next month's near its start. */
export async function ensureCards(db: Db, today: string) {
  const month = monthOf(today);
  const due = [...new Set([month, monthOf(addDays(today, GAMES.bingo.aheadDays))])];
  const read = () => db.select().from(bingoCards).where(gte(bingoCards.month, addMonths(month, -1)));
  const have = await read();
  const missing = due.flatMap((m) => BINGO_LEVELS.filter((level) => !have.some((c) => c.month === m && c.level === level)).map((level) => ({ month: m, level })));
  if (!missing.length) return have;
  const list = await bingoStars(db);
  await db.insert(bingoCards).values(missing.map((x) => ({ ...x, squares: makeCard(x.level, list) }))).onConflictDoNothing();
  return read(); // someone else may have made them first
}

// Guess the Tier (docs/GAMES.md, item 8): picking the day's clips, and scoring guesses.
import { addDays, GAMES, guessReward, guessScore, inWholeTiers, seasonOf, utcDay, wholeTier, youtubeId, type GuessAnswer, type GuessDay } from "@kaizo/shared";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { guesses, guessRounds, guessTotals, players, records, stars } from "../db/schema";
import { hasTime, randomPick } from "../hackClear";
import { fail } from "../http";
import type { Tx } from "../routes/mod/common";
import { pay } from "./wallet";

interface Clip {
  starId: number;
  tier: number;
  videoUrl: string;
}
/** Whether a video can be shown on the site; null when YouTube didn't answer. */
export type ClipCheck = (videoUrl: string) => Promise<boolean | null>;

/** Asks YouTube about a video. Removed, private and non-embeddable ones get an error. */
export const embeddable: ClipCheck = async (videoUrl) => {
  try {
    const link = `https://www.youtube.com/watch?v=${youtubeId(videoUrl)}`;
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`, { signal: AbortSignal.timeout(4000) });
    await res.body?.cancel();
    return res.ok ? true : res.status === 429 || res.status >= 500 ? null : false;
  } catch {
    return null;
  }
};

/** Most videos looked up at YouTube in one go: a Worker may make only 50 requests, the database's included. */
const MAX_CHECKS = 15;

/**
 * Clears that work as a clip: on YouTube, and only that star. A link with a start time isn't used, nor
 * a video that several clears link to, since those are long runs.
 */
async function loadClips(db: Db, starId?: number): Promise<Clip[]> {
  const [clears, list, banned] = await Promise.all([
    db
      .select({ starId: records.starId, playerId: records.playerId, videoUrl: records.videoUrl })
      .from(records)
      .where(and(eq(records.status, "approved"), isNotNull(records.videoUrl))),
    db.select({ id: stars.id, tier: stars.tier }).from(stars).where(isNull(stars.archivedAt)),
    db.select({ id: players.id }).from(players).where(isNotNull(players.bannedAt)),
  ]);
  const tierOf = new Map(list.map((s) => [s.id, s.tier]));
  const out = new Set(banned.map((p) => p.id));
  const starsIn = new Map<string, Set<number>>();
  for (const r of clears) {
    const id = youtubeId(r.videoUrl!);
    if (id) starsIn.set(id, (starsIn.get(id) ?? new Set()).add(r.starId));
  }
  return clears.flatMap((r) => {
    const id = youtubeId(r.videoUrl!);
    const tier = tierOf.get(r.starId);
    if (!id || tier === undefined || out.has(r.playerId) || starsIn.get(id)!.size > 1 || hasTime(r.videoUrl!)) return [];
    return starId === undefined || r.starId === starId ? [{ starId: r.starId, tier, videoUrl: r.videoUrl! }] : [];
  });
}

/** The first of a few random clips that plays; failing that, one nobody could check, or nothing. */
async function firstPlayable(clips: Clip[], check: ClipCheck, budget: { checks: number }): Promise<Clip | null> {
  // One clip per star, so a star with many clears isn't likelier.
  const byStar = new Map(randomPick(clips, clips.length).map((x) => [x.starId, x]));
  for (const clip of randomPick([...byStar.values()], 4)) {
    if (budget.checks-- <= 0) return clip;
    if ((await check(clip.videoUrl)) !== false) return clip;
  }
  return null;
}

/** When each star was last used, or will be. */
async function lastUsed(db: Db) {
  const rows = await db.select({ starId: guessRounds.starId, day: max(guessRounds.day) }).from(guessRounds).groupBy(guessRounds.starId);
  return new Map(rows.map((r) => [r.starId, r.day!]));
}

const rested = (used: Map<number, string>, day: string) => (clip: Clip) =>
  (used.get(clip.starId) ?? "") < addDays(day, -(wholeTier(clip.tier) >= GAMES.guess.hardTier ? GAMES.guess.hardRepeatDays : GAMES.guess.repeatDays));

/** Picks the clips of each day that has none yet. Safe to run twice, or twice at once. */
export async function ensureGuessDays(db: Db, days: string[], check: ClipCheck = embeddable) {
  const have = new Set((await db.selectDistinct({ day: guessRounds.day }).from(guessRounds).where(inArray(guessRounds.day, days))).map((r) => r.day));
  const missing = days.filter((d) => !have.has(d));
  if (!missing.length) return;
  const [clips, used] = await Promise.all([loadClips(db), lastUsed(db)]);
  const budget = { checks: MAX_CHECKS };
  for (const day of missing.sort()) {
    // Not enough lookups left for a whole day: the next run picks it.
    if (budget.checks < GAMES.guess.tiers.length) break;
    const picks: Clip[] = [];
    for (const range of GAMES.guess.tiers) {
      const free = clips.filter((x) => !picks.some((p) => p.starId === x.starId));
      const fits = free.filter((x) => inWholeTiers(x.tier, range));
      // Fewer demands when nothing fits them all, so there are always five.
      const choices = [fits.filter(rested(used, day)), fits, free].find((list) => list.length);
      const pick = choices && (await firstPlayable(choices, check, budget));
      if (pick) picks.push(pick);
    }
    if (!picks.length) continue;
    for (const p of picks) used.set(p.starId, day);
    // All in one statement: if someone else picked the day meanwhile, none of these get in.
    await db
      .insert(guessRounds)
      .values(randomPick(picks, picks.length).map((p, i) => ({ day, round: i + 1, ...p })))
      .onConflictDoNothing();
  }
}

/** Another clip for a round: of `starId`, or a random one from the same tier range when it's null. */
export async function pickClip(db: Db, round: { day: string; tier: number; starId: number }, starId: number | null, check: ClipCheck = embeddable) {
  const [clips, used] = await Promise.all([loadClips(db, starId ?? undefined), lastUsed(db)]);
  const today = await db.select({ starId: guessRounds.starId }).from(guessRounds).where(eq(guessRounds.day, round.day));
  if (starId !== null && today.some((r) => r.starId === starId)) fail(409, "That star is already one of that day's clips");
  const range = GAMES.guess.tiers.find((t) => inWholeTiers(round.tier, t))!;
  const fits = starId !== null ? clips : clips.filter((x) => inWholeTiers(x.tier, range) && !today.some((r) => r.starId === x.starId));
  const free = starId !== null ? [] : fits.filter(rested(used, round.day));
  const clip = await firstPlayable(free.length ? free : fits, check, { checks: MAX_CHECKS });
  return clip ?? fail(409, starId !== null ? "That star has no clear on YouTube that starts at the beginning and can be shown here" : "No other clip fits");
}

/** Today's clips, and an account's answers so far. */
export async function guessToday(db: Db, userId: number | null): Promise<GuessDay> {
  const day = utcDay(Date.now());
  const load = () => db.select().from(guessRounds).where(eq(guessRounds.day, day)).orderBy(asc(guessRounds.round));
  let rounds = await load();
  if (!rounds.length) {
    await ensureGuessDays(db, [day]);
    rounds = await load();
  }
  const [[top], mine] = await Promise.all([
    db.select({ tier: stars.tier }).from(stars).where(isNull(stars.archivedAt)).orderBy(desc(stars.tier)).limit(1),
    userId === null ? [] : db.select().from(guesses).where(and(eq(guesses.userId, userId), eq(guesses.day, day))).orderBy(asc(guesses.round)),
  ]);
  const answers: GuessAnswer[] = mine.length ? await answersFor(db, day, mine) : [];
  return { day, rounds: rounds.map((r) => ({ round: r.round, videoId: youtubeId(r.videoUrl)! })), topTier: top?.tier ?? 1, answers };
}

/** What guesses turned out to be, with everyone's average. */
async function answersFor(db: Tx, day: string, mine: { round: number; guess: number; score: number }[]): Promise<GuessAnswer[]> {
  const rounds = mine.map((m) => m.round);
  const [rows, totals] = await Promise.all([
    db
      .select({ round: guessRounds.round, tier: guessRounds.tier, star: { id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name } })
      .from(guessRounds)
      .innerJoin(stars, eq(guessRounds.starId, stars.id))
      .where(and(eq(guessRounds.day, day), inArray(guessRounds.round, rounds))),
    db
      .select({
        round: guessTotals.round,
        n: sql<number>`sum(${guessTotals.count})`,
        sum: sql<number>`sum(${guessTotals.count} * ${guessTotals.guess})`,
      })
      .from(guessTotals)
      .where(and(eq(guessTotals.day, day), inArray(guessTotals.round, rounds)))
      .groupBy(guessTotals.round),
  ]);
  return mine.flatMap(({ round, guess, score }) => {
    const row = rows.find((r) => r.round === round);
    const total = totals.find((t) => t.round === round);
    if (!row) return [];
    return [{ round, guess, score, tier: row.tier, star: { ...row.star, tier: row.tier }, average: total ? Math.round(total.sum / total.n) : guess, guesses: total?.n ?? 1 }];
  });
}

/**
 * Takes a guess and returns the answer. An account's first guess for a clip is final, and its last one
 * of the day pays. Yesterday's clips still work, for someone who was playing at midnight.
 */
export async function takeGuess(db: Db, userId: number | null, day: string, round: number, guess: number): Promise<{ answer: GuessAnswer; finished: boolean }> {
  const today = utcDay(Date.now());
  if (day !== today && day !== addDays(today, -1)) fail(410, "That day is over. Reload the page for today's clips.");
  return db.transaction(async (tx) => {
    const rounds = await tx.select({ round: guessRounds.round, tier: guessRounds.tier }).from(guessRounds).where(eq(guessRounds.day, day));
    const clip = rounds.find((r) => r.round === round) ?? fail(404, "No such clip");
    let mine = { round, guess, score: guessScore(guess, clip.tier) };
    let finished = false;
    const first = userId === null || (await tx.insert(guesses).values({ userId, day, ...mine }).onConflictDoNothing().returning({ round: guesses.round })).length > 0;
    if (first)
      await tx
        .insert(guessTotals)
        .values({ day, round, guess, count: 1 })
        .onConflictDoUpdate({ target: [guessTotals.day, guessTotals.round, guessTotals.guess], set: { count: sql`${guessTotals.count} + 1` } });
    if (userId !== null) {
      const all = await tx.select().from(guesses).where(and(eq(guesses.userId, userId), eq(guesses.day, day)));
      const own = all.find((g) => g.round === round)!;
      mine = { round, guess: own.guess, score: own.score };
      if (first && all.length === rounds.length) {
        const score = all.reduce((sum, g) => sum + g.score, 0);
        const reward = guessReward(score);
        finished = true;
        if (reward.coins > 0) await pay(tx, [{ userId, key: `guess:${day}`, kind: "guess", ...reward, season: seasonOf(day), note: { day, score } }]);
      }
    }
    const [answer] = await answersFor(tx, day, [mine]);
    return { answer: answer!, finished };
  });
}

/** Clips from today on, for mods. */
export async function upcomingClips(db: Db) {
  const today = utcDay(Date.now());
  const [rows, guessed] = await Promise.all([
    db
      .select({ clip: guessRounds, star: { id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name } })
      .from(guessRounds)
      .innerJoin(stars, eq(guessRounds.starId, stars.id))
      .where(gte(guessRounds.day, today))
      .orderBy(asc(guessRounds.day), asc(guessRounds.round)),
    db.selectDistinct({ day: guessTotals.day, round: guessTotals.round }).from(guessTotals).where(gte(guessTotals.day, today)),
  ]);
  return rows.map(({ clip, star }) => ({
    day: clip.day,
    round: clip.round,
    star: { ...star, tier: clip.tier },
    videoUrl: clip.videoUrl,
    taken: guessed.some((g) => g.day === clip.day && g.round === clip.round),
  }));
}

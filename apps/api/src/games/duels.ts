// Duels (docs/GAMES.md, item 13): moving them on, and reading them. Nothing runs by itself when a
// deadline passes: a duel is brought up to date when someone opens it, and every night.
import {
  addDays, duelLoser, duelOptions, GAMES, isFresh, parseUtc, utcDay,
  type DuelDetail, type DuelStar, type DuelSummary, type PickResult,
} from "@kaizo/shared";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { duelPicks, duels, players, records, stars, submissions, users } from "../db/schema";
import { randomPick } from "../hackClear";
import type { Tx } from "../routes/mod/common";
import { pay, type Owed } from "./wallet";

type Duel = typeof duels.$inferSelect;
type Pick = typeof duelPicks.$inferSelect;
export type Side = "challenger" | "opponent";

/** To the second, like a submission's time, so "submitted after it was picked" compares fairly. */
export const stamp = (now: number) => new Date(Math.floor(now / 1000) * 1000).toISOString();
const after = (now: number, hours: number) => stamp(now + hours * 60 * 60 * 1000);
export const pickDeadline = (now: number) => after(now, GAMES.duels.pickHours);
export const sideOf = (d: { challengerId: number; opponentId: number }, userId: number | undefined): Side | null => (d.challengerId === userId ? "challenger" : d.opponentId === userId ? "opponent" : null);


/** Every listed star two accounts have cleared, by account. */
export async function clearsOfBoth(tx: Tx, userIds: number[]) {
  const rows = await tx
    .select({ userId: users.id, id: stars.id, tier: stars.tier })
    .from(users)
    .innerJoin(records, eq(records.playerId, users.playerId))
    .innerJoin(stars, eq(records.starId, stars.id))
    .where(and(inArray(users.id, userIds), eq(records.status, "approved"), isNull(stars.archivedAt)));
  return (userId: number) => rows.filter((r) => r.userId === userId).map(({ id, tier }) => ({ id, tier }));
}

/** What `userId` can set the other player in this duel. */
export async function optionsFor(tx: Tx, duel: Duel, userId: number, picks: Pick[]) {
  const other = duel.challengerId === userId ? duel.opponentId : duel.challengerId;
  const clears = await clearsOfBoth(tx, [duel.challengerId, duel.opponentId]);
  const used = new Set(picks.flatMap((p) => (p.starId ? [p.starId] : [])));
  return duelOptions(clears(userId), new Set(clears(other).map((s) => s.id)), { from: duel.tierMin, to: duel.tierMax }, used);
}

/** Brings a duel up to date. True if it paid anyone. */
export async function advanceDuel(db: Db, duelId: number, now = Date.now()): Promise<boolean> {
  return db.transaction(async (tx) => {
    let [duel] = await tx.select().from(duels).where(eq(duels.id, duelId));
    if (!duel) return false;
    if (duel.status === "challenged") {
      if (now >= parseUtc(duel.createdAt) + GAMES.duels.expireDays * 24 * 60 * 60 * 1000)
        await tx.update(duels).set({ status: "expired", endedAt: stamp(now) }).where(eq(duels.id, duelId));
      return false;
    }
    if (duel.status !== "active") return false;
    const both = [duel.challengerId, duel.opponentId];
    let picks = await tx.select().from(duelPicks).where(eq(duelPicks.duelId, duelId));
    const current = () => picks.filter((p) => p.round === duel!.round);

    if (!duel.playBy) {
      const missing = both.filter((id) => !current().some((p) => p.forUserId === id));
      if (missing.length && now < parseUtc(duel.pickBy!)) return false;
      for (const forUserId of missing) {
        const [star] = randomPick(await optionsFor(tx, duel, both.find((id) => id !== forUserId)!, picks), 1);
        const pick = { duelId, round: duel.round, forUserId, starId: star?.id ?? null, pickedBySite: true, result: star ? null : ("pass" as const), createdAt: stamp(now) };
        picks = [...picks, ...(await tx.insert(duelPicks).values(pick).returning())];
      }
      duel = { ...duel, playBy: after(now, duel.roundDays * 24) };
      await tx.update(duels).set({ playBy: duel.playBy }).where(eq(duels.id, duelId));
    }

    for (const pick of current().filter((p) => !p.result)) {
      const { result, submissionId } = await outcome(tx, pick, duel.playBy!, now);
      if (!result) continue;
      await tx
        .update(duelPicks)
        .set({ result, submissionId })
        .where(and(eq(duelPicks.duelId, duelId), eq(duelPicks.round, pick.round), eq(duelPicks.forUserId, pick.forUserId)));
      picks = picks.map((p) => (p === pick ? { ...p, result } : p));
    }
    if (current().some((p) => !p.result)) return false;

    const misses = (id: number) => picks.filter((p) => p.forUserId === id && p.result === "miss").length;
    const [a, b] = [misses(duel.challengerId), misses(duel.opponentId)];
    const loser = duelLoser(a, b, duel.letters);
    // With nothing left for either to pick, whoever has fewer letters wins.
    const stuck = current().every((p) => p.result === "pass");
    if (!loser && !stuck) {
      await tx.update(duels).set({ round: duel.round + 1, playBy: null, pickBy: pickDeadline(now) }).where(eq(duels.id, duelId));
      return false;
    }
    const winnerId = loser === "challenger" || (!loser && a > b) ? duel.opponentId : loser === "opponent" || a < b ? duel.challengerId : null;
    return finishDuel(tx, duel, picks, winnerId, both, now);
  });
}

/** Ends a duel and pays those in `paid`, if a round was played. Only the first one a month between two players pays. */
export async function finishDuel(tx: Tx, duel: Duel, picks: Pick[], winnerId: number | null, paid: number[], now = Date.now()): Promise<boolean> {
  const done = await tx
    .update(duels)
    .set({ status: "done", winnerId, endedAt: stamp(now) })
    .where(and(eq(duels.id, duel.id), eq(duels.status, "active")))
    .returning({ id: duels.id });
  const rounds = [...new Set(picks.map((p) => p.round))].map((r) => picks.filter((p) => p.round === r));
  const played = rounds.some((r) => r.length === 2 && r.every((p) => p.result) && r.some((p) => p.result !== "pass"));
  if (!done.length || !played || !paid.length) return false;
  const names = await tx
    .select({ id: users.id, account: users.displayName, player: players.displayName })
    .from(users)
    .leftJoin(players, eq(users.playerId, players.id))
    .where(inArray(users.id, [duel.challengerId, duel.opponentId]));
  const month = utcDay(now).slice(0, 7);
  await pay(
    tx,
    paid.map((userId): Owed => {
      const other = names.find((n) => n.id !== userId)!;
      const reward = GAMES.rewards.duel[userId === winnerId ? "win" : "finish"];
      return { userId, key: `duel:${month}:${other.id}`, kind: "duel", ...reward, note: { duel: duel.id, opponent: other.player ?? other.account } };
    }),
  );
  return true;
}

/** Whether a star was cleared for a duel: submitted between being picked and the deadline, with a fresh date. */
async function outcome(tx: Tx, pick: Pick, playBy: string, now: number): Promise<{ result: PickResult | null; submissionId?: number; waiting?: boolean }> {
  const [star] = pick.starId ? await tx.select({ archivedAt: stars.archivedAt }).from(stars).where(eq(stars.id, pick.starId)) : [];
  if (!star || star.archivedAt) return { result: "pass" };
  const subs = await tx
    .select()
    .from(submissions)
    .where(
      and(
        eq(submissions.userId, pick.forUserId),
        inArray(submissions.status, ["pending", "approved"]),
        gte(submissions.createdAt, pick.createdAt.slice(0, 10)),
        or(eq(submissions.starId, pick.starId!), isNotNull(submissions.hackClear)),
      ),
    )
    .orderBy(asc(submissions.id));
  let waiting = false;
  for (const sub of subs) {
    const at = parseUtc(sub.createdAt);
    const inRun = sub.hackClear?.stars.find((s) => s.starId === pick.starId);
    const forStar = sub.hackClear ? inRun && (sub.status === "pending" || inRun.approved) : true;
    if (!forStar || at < parseUtc(pick.createdAt) || at >= parseUtc(playBy)) continue;
    if (!isFresh(sub.achievedAt, utcDay(now), pick.createdAt.slice(0, 10))) continue;
    if (sub.status === "approved") return { result: "hit", submissionId: sub.id };
    waiting = true;
  }
  return { result: waiting || now < parseUtc(playBy) ? null : "miss", waiting };
}

/** Brings the duels of one account up to date. True if any of them paid. */
export async function advanceMine(db: Db, userId: number, now = Date.now()): Promise<boolean> {
  const open = await db.select({ id: duels.id }).from(duels).where(and(mine(userId), inArray(duels.status, ["challenged", "active"])));
  let paid = false;
  for (const { id } of open.slice(0, 2 * GAMES.duels.maxActive)) paid = (await advanceDuel(db, id, now)) || paid;
  return paid;
}
export const mine = (userId: number) => or(eq(duels.challengerId, userId), eq(duels.opponentId, userId));

/** For the nightly job: a few duels whose deadline has passed, longest ago first. The rest wait for the next night, or for someone to open them. */
export async function advanceDueDuels(db: Db, now = Date.now()) {
  const at = stamp(now);
  const due = await db
    .select({ id: duels.id })
    .from(duels)
    .where(
      or(
        and(eq(duels.status, "challenged"), lt(duels.createdAt, `${addDays(utcDay(now), -GAMES.duels.expireDays)}`)),
        and(eq(duels.status, "active"), sql`coalesce(${duels.playBy}, ${duels.pickBy}) <= ${at}`),
      ),
    )
    .orderBy(asc(sql`coalesce(${duels.playBy}, ${duels.pickBy}, ${duels.createdAt})`))
    .limit(1);
  for (const { id } of due) await advanceDuel(db, id, now);
}

// ---------- reading ----------

/** Puts names and letters to duels, and says what `userId` has to do in each. */
async function describeDuels(db: Db, rows: Duel[], userId: number | undefined) {
  if (!rows.length) return { summaries: [] as DuelSummary[], picks: [] as Pick[] };
  const [picks, people] = await Promise.all([
    db.select().from(duelPicks).where(inArray(duelPicks.duelId, rows.map((d) => d.id))),
    db
      .select({ id: users.id, account: users.displayName, slug: players.slug, name: players.displayName })
      .from(users)
      .leftJoin(players, eq(users.playerId, players.id))
      .where(inArray(users.id, [...new Set(rows.flatMap((d) => [d.challengerId, d.opponentId]))])),
  ]);
  const player = (d: Duel, id: number) => {
    const p = people.find((x) => x.id === id)!;
    return { slug: p.slug ?? "", displayName: p.name ?? p.account, misses: picks.filter((x) => x.duelId === d.id && x.forUserId === id && x.result === "miss").length };
  };
  const summaries = rows.map((d): DuelSummary => {
    const you = sideOf(d, userId);
    const now = picks.filter((p) => p.duelId === d.id && p.round === d.round);
    const turn =
      d.status === "challenged"
        ? you === "opponent" ? "answer" : null
        : d.status !== "active" || !you
          ? null
          : d.playBy
            ? now.some((p) => p.forUserId === userId && !p.result) ? "play" : null
            : now.some((p) => p.forUserId !== userId) ? null : "pick";
    return {
      id: d.id, status: d.status, tierMin: d.tierMin, tierMax: d.tierMax, letters: d.letters, roundDays: d.roundDays, round: d.round,
      challenger: player(d, d.challengerId), opponent: player(d, d.opponentId),
      pickBy: d.status === "active" ? d.pickBy : null, playBy: d.status === "active" ? d.playBy : null,
      winner: d.winnerId === null ? null : sideOf(d, d.winnerId), createdAt: d.createdAt, turn,
    };
  });
  return { summaries, picks };
}

export async function duelList(db: Db, userId: number | undefined) {
  const [own, recent] = await Promise.all([
    userId ? db.select().from(duels).where(and(mine(userId), inArray(duels.status, ["challenged", "active"]))).orderBy(desc(duels.id)) : [],
    db.select().from(duels).where(inArray(duels.status, ["active", "done"])).orderBy(desc(sql`coalesce(${duels.endedAt}, ${duels.createdAt})`)).limit(20),
  ]);
  const { summaries } = await describeDuels(db, [...own, ...recent.filter((r) => !own.some((o) => o.id === r.id))], userId);
  return { mine: summaries.slice(0, own.length), recent: summaries.filter((s) => recent.some((r) => r.id === s.id)) };
}

export async function duelDetail(db: Db, duel: Duel, userId: number | undefined): Promise<DuelDetail> {
  const { summaries, picks } = await describeDuels(db, [duel], userId);
  const summary = summaries[0]!;
  const ids = picks.flatMap((p) => (p.starId ? [p.starId] : []));
  const named = ids.length
    ? await db.select({ id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, tier: stars.tier }).from(stars).where(inArray(stars.id, ids))
    : [];
  // Nobody sees this round's picks until both are in.
  const secret = duel.status === "active" && !duel.playBy ? duel.round : null;
  const rounds = [];
  for (const round of [...new Set(picks.map((p) => p.round))].filter((r) => r !== secret).sort((a, b) => b - a)) {
    const star = async (id: number): Promise<DuelStar | null> => {
      const p = picks.find((x) => x.round === round && x.forUserId === id);
      if (!p) return null;
      const playing = !p.result && duel.status === "active" && duel.playBy;
      const waiting = playing ? !!(await outcome(db, p, duel.playBy!, Date.now())).waiting : false;
      return { star: named.find((s) => s.id === p.starId) ?? null, pickedBySite: p.pickedBySite, result: p.result, waiting };
    };
    rounds.push({ round, challenger: await star(duel.challengerId), opponent: await star(duel.opponentId) });
  }
  const options = summary.turn === "pick" ? (await optionsFor(db, duel, userId!, picks)).map((s) => s.id) : [];
  return { ...summary, rounds, you: sideOf(duel, userId), options };
}

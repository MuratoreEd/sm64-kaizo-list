// Paying out coins and season points (docs/GAMES.md, item 4). Call settleClears() in the transaction
// that adds clears, and revokeClears() in the one that removes them.
import { canUse, eventReward, GAMES, inEvent, isFresh, parseUtc, seasonOf, starLetters, utcDay } from "@kaizo/shared";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { records, rewards, starEvents, stars, submissions, users } from "../db/schema";
import { nowIso } from "../http";
import type { Tx } from "../routes/mod/common";
import { reopenBounties, settleBounties } from "./bounties";
import { settleFirstSteps } from "./firstSteps";
import { packRewards } from "./packs";
import { pay, starNotes, type Owed } from "./wallet";

type EventRow = typeof starEvents.$inferSelect;

/** What an event star's reward is stored under: "daily:2027-01-05", "weekly:2027-01-04:easy". */
export const eventKey = (e: Pick<EventRow, "kind" | "slot" | "startsAt">) => [e.kind, e.startsAt.slice(0, 10), e.slot].filter(Boolean).join(":");

export interface SettledClear {
  /** Null when an event star was beaten again: that adds no clear. */
  recordId: number | null;
  starId: number;
  achievedAt: string | null;
}

/** The submission the clears came from. */
export type SettledSubmission = Pick<typeof submissions.$inferSelect, "id" | "eventId" | "createdAt">;

/**
 * Pays the player's account what these clears are worth. The same thing never pays twice, and a
 * reward that was revoked comes back. Does nothing for a player without an account, or whose account
 * can't use games yet (FEATURES in shared). A handful of statements however many clears there are (one API request may make only 50).
 */
export async function settleClears(tx: Tx, playerId: number, clears: SettledClear[], submission: SettledSubmission | null = null) {
  if (!clears.length) return;
  await payClears(tx, playerId, clears, submission);
  // Even when this player gets nothing: someone else's clear may have been waiting for this one.
  await settleBounties(tx, clears.map((x) => x.starId));
}

async function payClears(tx: Tx, playerId: number, clears: SettledClear[], submission: SettledSubmission | null) {
  const [user] = await tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.playerId, playerId));
  if (!user || !canUse(user.role, "games")) return;
  const today = utcDay(Date.now());
  const owed: Owed[] = [];
  let checkSteps = false;
  const owe = (r: Omit<Owed, "userId">) => owed.push({ ...r, userId: user.id });

  const added = clears.filter((x): x is SettledClear & { recordId: number } => x.recordId !== null);
  if (added.length) {
    // Rewards these clears had before: a removed clear that was put back, or one that was edited.
    const before = await tx
      .select()
      .from(rewards)
      .where(and(eq(rewards.userId, user.id), inArray(rewards.recordId, added.map((x) => x.recordId))));
    const had = new Map(before.filter((r) => r.kind === "clear").map((r) => [r.recordId, r.coins]));

    // Any fresh clear.
    const fresh = added.filter((x) => isFresh(x.achievedAt, today));
    const rule = GAMES.rewards.clear;
    let budget = 0;
    if (fresh.some((x) => !had.has(x.recordId))) {
      const day = submission ? utcDay(parseUtc(submission.createdAt)) : today;
      budget = Math.min(rule.perSubmission, rule.perDay - (await clearCoinsOn(tx, user.id, day)));
    }
    for (const x of fresh) {
      const coins = had.get(x.recordId) ?? (budget >= rule.coins ? rule.coins : 0);
      if (!coins) continue;
      if (!had.has(x.recordId)) budget -= coins;
      owe({ key: `clear:${x.recordId}`, kind: "clear", coins, recordId: x.recordId, submissionId: submission?.id, starId: x.starId });
    }

    // What else a clear paid before it was removed, now that it's back: its vote, and while it's
    // still fresh its letters and steps, even if the star has moved to another tier since.
    for (const { key, kind, coins, recordId, revokedAt } of before) {
      if (!revokedAt || (kind !== "vote" && kind !== "letter" && kind !== "stairs")) continue;
      const x = added.find((a) => a.recordId === recordId)!;
      if (kind === "vote" || fresh.includes(x)) owe({ key, kind, coins, recordId, starId: x.starId, note: placeNote(key) });
    }

    const listed = await tx
      .select({ recordId: records.id, starId: records.starId, achievedAt: records.achievedAt, stage: stars.stage, name: stars.name, tier: stars.tier })
      .from(records)
      .innerJoin(stars, eq(records.starId, stars.id))
      .where(and(eq(records.playerId, playerId), eq(records.status, "approved"), isNull(stars.archivedAt)));

    // Letters and steps that only fresh clears fill.
    if (fresh.length) {
      checkSteps = true;
      const starByRecord = new Map(listed.map((r) => [r.recordId, r]));
      const freshIds = new Set(fresh.map((x) => x.recordId));
      const others = listed.filter((r) => !freshIds.has(r.recordId));
      const filled = new Set([...owed.map((r) => r.key), ...others.flatMap(placesOf).map((p) => p.key)]);
      for (const x of fresh) {
        const star = starByRecord.get(x.recordId); // none when it's archived
        for (const place of star ? placesOf(star) : []) {
          if (filled.has(place.key)) continue;
          filled.add(place.key);
          owe({ ...place, coins: GAMES.rewards[place.kind].coins, recordId: x.recordId, submissionId: submission?.id, starId: x.starId, note: placeNote(place.key) });
        }
      }
    }

    owed.push(...(await packRewards(tx, user.id, added, listed, today)));
  }

  // The daily or weekly star.
  if (submission?.eventId) {
    const [event] = await tx.select().from(starEvents).where(eq(starEvents.id, submission.eventId));
    const clear = event && clears.find((x) => x.starId === event.starId);
    if (event && clear && inEvent(event, clear.achievedAt, today)) {
      owe({
        key: eventKey(event),
        kind: event.kind,
        ...eventReward(event.kind, event.tier),
        season: seasonOf(event.startsAt.slice(0, 10)),
        recordId: clear.recordId,
        submissionId: submission.id,
        starId: event.starId,
      });
    }
  }

  await pay(tx, owed);
  if (checkSteps) await settleFirstSteps(tx, user, playerId);
}

/** What a clear of this star fills: its letters of the alphabet and its step of the stairs. */
const placesOf = (s: { stage: string; name: string; tier: number }): { key: string; kind: "letter" | "stairs" }[] => [
  ...starLetters(s).map((l) => ({ key: `letter:${l}`, kind: "letter" as const })),
  { key: `stairs:${s.tier}`, kind: "stairs" },
];
/** The letter or step in such a key, for the coin history. */
function placeNote(key: string): { letter?: string; step?: number } {
  const [kind, at] = key.split(":");
  return kind === "letter" ? { letter: at } : kind === "stairs" ? { step: Number(at) } : {};
}

/** Coins already paid for clears submitted (or, without a submission, added) on a UTC day. */
async function clearCoinsOn(tx: Tx, userId: number, day: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`coalesce(sum(${rewards.coins}), 0)` })
    .from(rewards)
    .leftJoin(submissions, eq(rewards.submissionId, submissions.id))
    .where(
      and(
        eq(rewards.userId, userId),
        eq(rewards.kind, "clear"),
        isNull(rewards.revokedAt),
        sql`substr(coalesce(${submissions.createdAt}, ${rewards.createdAt}), 1, 10) = ${day}`,
      ),
    );
  return row?.n ?? 0;
}

/** Takes back what removed clears paid. The balance may go below zero. A bounty won with one is open again. */
export async function revokeClears(tx: Tx, recordIds: number[]) {
  const reopened = await revoke(tx, recordIds);
  if (reopened.length) await settleBounties(tx, reopened);
}

/** Returns the stars whose bounty is open again. */
async function revoke(tx: Tx, recordIds: number[]): Promise<number[]> {
  if (!recordIds.length) return [];
  const gone = await tx
    .update(rewards)
    .set({ revokedAt: nowIso() })
    .where(
      and(
        isNull(rewards.revokedAt),
        or(
          inArray(rewards.recordId, recordIds),
          // A finished pack, a step of First Steps, a bingo line or a hit on Bowser was paid for all of its
          // clears. The last two are paid again (monthly.ts) if they still hold without this one.
          and(
            inArray(rewards.kind, ["pack", "author", "steps", "boss", "bingo"]),
            sql`exists (select 1 from json_each(${rewards.note}, '$.records') e where e.value in (${sql.join(recordIds.map((id) => sql`${id}`), sql`, `)}))`,
          ),
        ),
      ),
    )
    .returning({ kind: rewards.kind, bountyId: rewards.bountyId });
  const won = gone.flatMap((g) => (g.kind === "bounty" && g.bountyId ? [g.bountyId] : []));
  return won.length ? reopenBounties(tx, won) : [];
}

/** Works out a clear's rewards again after its player or date changed, or after it was put back. */
export async function resettleClear(tx: Tx, recordId: number) {
  const [record] = await tx.select().from(records).where(eq(records.id, recordId));
  await revoke(tx, [recordId]);
  if (!record || record.status !== "approved") return;
  const [paid] = await tx
    .select({ id: submissions.id, eventId: submissions.eventId, createdAt: submissions.createdAt })
    .from(rewards)
    .innerJoin(submissions, eq(rewards.submissionId, submissions.id))
    .where(eq(rewards.recordId, recordId))
    .limit(1);
  await settleClears(tx, record.playerId, [{ recordId, starId: record.starId, achievedAt: record.achievedAt }], paid ?? null);
}

/** Pays for the first vote on a star the account has cleared. Changing or withdrawing it later changes nothing. */
export async function settleVote(tx: Tx, userId: number, starId: number, recordId: number) {
  const [user] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId));
  if (!canUse(user?.role, "games")) return;
  const rule = GAMES.rewards.vote;
  const today = utcDay(Date.now());
  const [row] = await tx
    .select({ n: sql<number>`coalesce(sum(${rewards.coins}), 0)` })
    .from(rewards)
    .where(and(eq(rewards.userId, userId), eq(rewards.kind, "vote"), sql`substr(${rewards.createdAt}, 1, 10) = ${today}`));
  if ((row?.n ?? 0) + rule.coins > rule.perDay) return;
  await tx
    .insert(rewards)
    .values({ userId, key: `vote:${starId}`, kind: "vote", coins: rule.coins, season: seasonOf(today), recordId, note: (await starNotes(tx, [starId])).get(starId) })
    .onConflictDoNothing();
}

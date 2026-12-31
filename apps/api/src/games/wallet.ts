// The wallet: writing rewards, adding up a balance, and spending from it.
import { seasonOf, utcDay, type RewardEntry, type RewardKind } from "@kaizo/shared";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { rewards, stars } from "../db/schema";
import type { Tx } from "../routes/mod/common";

export type NewReward = typeof rewards.$inferInsert;
/** A reward to write. The season is today's unless given, and the star's name goes in the note. */
export type Owed = Omit<NewReward, "season"> & { season?: string; starId?: number };

/** Writes rewards in one statement. One that was paid before is left alone, or comes back if it was revoked. */
export async function pay(tx: Tx, owed: Owed[]) {
  if (!owed.length) return;
  const today = seasonOf(utcDay(Date.now()));
  const notes = await starNotes(tx, owed.flatMap((o) => (o.starId === undefined ? [] : [o.starId])));
  const excluded = (column: string) => sql.raw(`excluded.${column}`);
  await tx
    .insert(rewards)
    .values(owed.map(({ starId, ...r }) => ({ season: today, ...r, note: starId === undefined ? r.note : { ...notes.get(starId), ...r.note } })))
    .onConflictDoUpdate({
      target: [rewards.userId, rewards.key],
      set: {
        revokedAt: null,
        coins: excluded("coins"),
        points: excluded("points"),
        season: excluded("season"),
        recordId: excluded("record_id"),
        submissionId: excluded("submission_id"),
        note: excluded("note"),
      },
      setWhere: isNotNull(rewards.revokedAt),
    });
}

/** Names and slugs for the coin history, by star id. */
export async function starNotes(tx: Tx, starIds: number[]) {
  if (!starIds.length) return new Map<number, { star: string; slug: string }>();
  const rows = await tx
    .select({ id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name })
    .from(stars)
    .where(inArray(stars.id, [...new Set(starIds)]));
  return new Map(rows.map((s) => [s.id, { star: `${s.stage} – ${s.name}`, slug: s.slug }]));
}

export async function balance(tx: Tx, userId: number): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`coalesce(sum(${rewards.coins}), 0)` })
    .from(rewards)
    .where(and(eq(rewards.userId, userId), isNull(rewards.revokedAt)));
  return row?.n ?? 0;
}

/**
 * Spends coins, if the balance covers it: one statement, so two clicks at once can't overspend.
 * False when there isn't enough, or `key` was already bought.
 */
export async function spend(tx: Tx, userId: number, s: { key: string; kind: RewardKind; coins: number; note?: RewardEntry["note"]; bountyId?: number }): Promise<boolean> {
  if (!Number.isInteger(s.coins) || s.coins <= 0) throw new Error("spend() needs a positive whole number of coins");
  const result = await tx.run(sql`
    insert into rewards (user_id, key, kind, coins, season, note, bounty_id)
    select ${userId}, ${s.key}, ${s.kind}, ${-s.coins}, ${seasonOf(utcDay(Date.now()))}, ${s.note ? JSON.stringify(s.note) : null}, ${s.bountyId ?? null}
    where (select coalesce(sum(coins), 0) from rewards where user_id = ${userId} and revoked_at is null) >= ${s.coins}
    on conflict do nothing`);
  return result.rowsAffected > 0;
}

import { hasRole } from "@kaizo/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import type { SessionUser } from "../../auth/session";
import { players, records, stars } from "../../db/schema";
import { fail, intParam, jsonBody } from "../../http";
import { date, diff, text, url, type Tx } from "./common";
import { createPlayer } from "./players";
import { resettleClear, revokeClears, settleClears } from "../../games/settle";
import { recountForPlayers } from "../../votes";

export type RecordRow = typeof records.$inferSelect;

/** Current completion order of a star's approved clears, as record ids. */
export async function recordOrder(tx: Tx, starId: number): Promise<number[]> {
  const rows = await tx
    .select({ id: records.id })
    .from(records)
    .where(and(eq(records.starId, starId), eq(records.status, "approved")))
    .orderBy(asc(records.completionOrder), asc(records.id));
  return rows.map((r) => r.id);
}

/** Sets completion_order 1..n following `ids` (ids not in the star are ignored). */
export async function applyOrder(tx: Tx, starId: number, ids: number[]) {
  for (const [i, recordId] of ids.entries()) {
    await tx.update(records).set({ completionOrder: i + 1 }).where(and(eq(records.id, recordId), eq(records.starId, starId)));
  }
}

/**
 * Mods can't put clears on their own player or edit their own clears: like their own
 * submissions, those go through another mod. Admins are exempt.
 */
function ensureNotOwnClear(actor: SessionUser, playerId: number) {
  if (actor.playerId !== null && playerId === actor.playerId && !hasRole(actor.role, "admin"))
    fail(403, "You can't add or edit your own clears. Submit them from the Submit page and another mod will approve them.");
}

async function ensureNotDuplicate(tx: Tx, starId: number, playerId: number, exceptId?: number) {
  const [dup] = await tx
    .select({ id: records.id })
    .from(records)
    .where(and(eq(records.starId, starId), eq(records.playerId, playerId)));
  if (dup && dup.id !== exceptId) fail(409, "That player already has a clear on this star");
}

export const modRecordsRoute = new Hono<AppEnv>()
  /** Add a clear to a star (mounted at /mod/stars/:id/records). */
  .post("/stars/:id/records", async (c) => {
    const actor = c.var.user!;
    const starId = intParam(c, "id");
    const body = await jsonBody(c);
    const videoUrl = url(body, "videoUrl");
    const achievedAt = date(body, "achievedAt");
    const newPlayerName = text(body, "newPlayerName", { max: 60 });
    const db = c.var.db;
    const [star] = await db.select({ id: stars.id }).from(stars).where(eq(stars.id, starId));
    if (!star) fail(404, "Star not found");

    const record = await db.transaction(async (tx) => {
      let playerId: number;
      if (newPlayerName) {
        playerId = (await createPlayer(tx, actor.id, newPlayerName, null)).id;
      } else {
        playerId = Number(body.playerId);
        if (!Number.isInteger(playerId)) fail(400, "Pick a player or enter a new player name");
        const [p] = await tx.select({ id: players.id }).from(players).where(eq(players.id, playerId));
        if (!p) fail(404, "Player not found");
        ensureNotOwnClear(actor, playerId);
        await ensureNotDuplicate(tx, starId, playerId);
      }
      const [{ maxOrder }] = (await tx
        .select({ maxOrder: sql<number>`coalesce(max(${records.completionOrder}), 0)` })
        .from(records)
        .where(eq(records.starId, starId))) as [{ maxOrder: number }];
      const [row] = await tx
        .insert(records)
        .values({ starId, playerId, videoUrl, achievedAt, completionOrder: maxOrder + 1, status: "approved", verifiedBy: actor.id })
        .returning();
      await logAction(tx, actor.id, "record.create", { type: "record", id: row!.id }, undefined, row);
      // A new clear changes which votes count and the player's skill level.
      await recountForPlayers(tx, [playerId], actor.id, [starId]);
      await settleClears(tx, playerId, [{ recordId: row!.id, starId, achievedAt }]);
      return row!;
    });
    return c.json(record, 201);
  })

  .put("/stars/:id/records/order", async (c) => {
    const actor = c.var.user!;
    const starId = intParam(c, "id");
    const body = await jsonBody(c);
    const ids = body.recordIds;
    if (!Array.isArray(ids) || ids.some((x) => !Number.isInteger(x))) fail(400, "recordIds must be a list of ids");
    const db = c.var.db;
    const current = await recordOrder(db, starId);
    if (ids.length !== current.length || [...ids].sort().join() !== [...current].sort().join()) {
      fail(409, "The clears on this star changed. Reload and try again.");
    }
    if (ids.join() === current.join()) return c.json({ ok: true });
    await db.transaction(async (tx) => {
      await applyOrder(tx, starId, ids as number[]);
      await logAction(tx, actor.id, "records.reorder", { type: "star", id: starId }, { order: current }, { order: ids });
    });
    return c.json({ ok: true });
  })

  .patch("/records/:id", async (c) => {
    const actor = c.var.user!;
    const recordId = intParam(c, "id");
    const body = await jsonBody(c);
    const db = c.var.db;
    const [row] = await db.select().from(records).where(eq(records.id, recordId));
    if (!row) fail(404, "Clear not found");
    ensureNotOwnClear(actor, row.playerId);
    const patch: Partial<Pick<RecordRow, "videoUrl" | "achievedAt" | "playerId">> = {};
    if ("videoUrl" in body) patch.videoUrl = url(body, "videoUrl");
    if ("achievedAt" in body) patch.achievedAt = date(body, "achievedAt");
    if ("playerId" in body) {
      const pid = Number(body.playerId);
      const [p] = await db.select({ id: players.id }).from(players).where(eq(players.id, pid));
      if (!p) fail(404, "Player not found");
      ensureNotOwnClear(actor, pid);
      await ensureNotDuplicate(db, row.starId, pid, recordId);
      patch.playerId = pid;
    }
    const { before, after, changed } = diff(row, patch);
    if (!changed) return c.json(row);
    const updated = await db.transaction(async (tx) => {
      const [u] = await tx.update(records).set(after).where(eq(records.id, recordId)).returning();
      // starId is included for history filtering; it is not an edited field.
      await logAction(tx, actor.id, "record.update", { type: "record", id: recordId }, { ...before, starId: row.starId }, { ...after, starId: row.starId });
      if (after.playerId) await recountForPlayers(tx, [row.playerId, after.playerId], actor.id, [row.starId]);
      if (after.playerId || "achievedAt" in after) await resettleClear(tx, recordId);
      return u;
    });
    return c.json(updated);
  })

  .delete("/records/:id", async (c) => {
    const actor = c.var.user!;
    const recordId = intParam(c, "id");
    const db = c.var.db;
    const [row] = await db.select().from(records).where(eq(records.id, recordId));
    if (!row) fail(404, "Clear not found");
    await db.transaction(async (tx) => {
      await tx.delete(records).where(eq(records.id, recordId));
      await logAction(tx, actor.id, "record.delete", { type: "record", id: recordId }, row, undefined);
      await recountForPlayers(tx, [row.playerId], actor.id, [row.starId]);
      await revokeClears(tx, [recordId]);
    });
    return c.body(null, 204);
  });

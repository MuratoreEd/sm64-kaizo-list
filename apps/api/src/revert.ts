// How to undo each revertable audit action. Every revert first checks that the thing still looks
// like it did right after the original change; if someone changed it since, it refuses.
import { and, eq, sql } from "drizzle-orm";
import { logAction } from "./audit";
import type { Db } from "./db/client";
import { auditLog, backgroundSlides, hacks, images, playerAliases, players, records, starHacks, stars } from "./db/schema";
import { applySlot, isSlot, loadSlot } from "./routes/site-headers";
import { loadSlide } from "./routes/backgrounds";
import { fail, nowIso } from "./http";
import { applyLevelHeader, loadLevelHeader } from "./levels";
import { renumber, type Tx } from "./routes/mod/common";
import { applyOrder, recordOrder } from "./routes/mod/records";
import { applyStarFields, loadStarFields, setArchived } from "./routes/mod/stars";

type Json = Record<string, unknown>;
type Entry = typeof auditLog.$inferSelect;

export const REVERTABLE = new Set([
  "star.create",
  "star.update",
  "star.archive",
  "star.restore",
  "star.move",
  "record.create",
  "record.update",
  "record.delete",
  "records.reorder",
  "player.create",
  "player.update",
  "player.alias_add",
  "player.alias_remove",
  "hack.create",
  "hack.update",
  "site_header.update",
  "level_header.update",
  "background.create",
  "background.update",
  "background.delete",
]);

const CHANGED_SINCE = "This has changed since. Revert the newer change first.";
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Fails unless every field in `after` still has that value in `current`. Returns `before` limited to `allowed`. */
function checkFields(current: Json, before: Json, after: Json, allowed: string[]): Json {
  const out: Json = {};
  for (const key of allowed) {
    if (!(key in after)) continue;
    if (!same(current[key], after[key])) fail(409, CHANGED_SINCE);
    out[key] = before[key] ?? null;
  }
  return out;
}

async function undo(tx: Tx, e: Entry, before: Json, after: Json, actorId: number) {
  const id = e.entityId!;
  switch (e.action) {
    case "star.update": {
      const current = await loadStarFields(tx, id);
      if (!current) fail(409, "That star no longer exists");
      const restore = checkFields(current as unknown as Json, before, after, ["stage", "name", "tier", "description", "videoUrl", "hacks", "headerImageId", "headerFocusX", "headerFocusY"]);
      await applyStarFields(tx, id, restore, actorId);
      return;
    }
    case "star.create":
    case "star.restore": {
      const [s] = await tx.select().from(stars).where(eq(stars.id, id));
      if (!s || s.archivedAt) fail(409, CHANGED_SINCE);
      await setArchived(tx, id, true);
      return;
    }
    case "star.archive": {
      const [s] = await tx.select().from(stars).where(eq(stars.id, id));
      if (!s || !s.archivedAt) fail(409, CHANGED_SINCE);
      await setArchived(tx, id, false);
      return;
    }
    case "star.move": {
      const want = after.sortKeys as Record<string, number>;
      const back = before.sortKeys as Record<string, number>;
      for (const [starId, key] of Object.entries(want)) {
        const [s] = await tx.select({ sortKey: stars.sortKey }).from(stars).where(eq(stars.id, Number(starId)));
        if (!s || s.sortKey !== key) fail(409, CHANGED_SINCE);
      }
      for (const [starId, key] of Object.entries(back)) await tx.update(stars).set({ sortKey: key }).where(eq(stars.id, Number(starId)));
      await renumber(tx);
      return;
    }
    case "record.create": {
      const deleted = await tx.delete(records).where(eq(records.id, id)).returning();
      if (!deleted.length) fail(409, "That clear was already removed");
      return;
    }
    case "record.delete": {
      const row = before as typeof records.$inferInsert;
      const [exists] = await tx.select({ id: records.id }).from(records).where(eq(records.id, id));
      if (exists) fail(409, "That clear already exists");
      const [dup] = await tx
        .select({ id: records.id })
        .from(records)
        .where(and(eq(records.starId, row.starId), eq(records.playerId, row.playerId)));
      if (dup) fail(409, "That player has another clear on this star now");
      const [s] = await tx.select({ id: stars.id }).from(stars).where(eq(stars.id, row.starId));
      const [p] = await tx.select({ id: players.id }).from(players).where(eq(players.id, row.playerId));
      if (!s || !p) fail(409, "The star or player for that clear no longer exists");
      await tx.insert(records).values(row);
      return;
    }
    case "record.update": {
      const [r] = await tx.select().from(records).where(eq(records.id, id));
      if (!r) fail(409, "That clear no longer exists");
      const restore = checkFields(r as unknown as Json, before, after, ["videoUrl", "achievedAt", "playerId"]);
      await tx.update(records).set(restore).where(eq(records.id, id));
      return;
    }
    case "records.reorder": {
      const current = await recordOrder(tx, id);
      if (!same(current, after.order)) fail(409, CHANGED_SINCE);
      await applyOrder(tx, id, before.order as number[]);
      return;
    }
    case "player.create": {
      const [{ n }] = (await tx.select({ n: sql<number>`count(*)` }).from(records).where(eq(records.playerId, id))) as [{ n: number }];
      if (n > 0) fail(409, "That player has clears now. Remove or move them first.");
      const deleted = await tx.delete(players).where(eq(players.id, id)).returning();
      if (!deleted.length) fail(409, "That player no longer exists");
      return;
    }
    case "player.update": {
      const [p] = await tx.select().from(players).where(eq(players.id, id));
      if (!p) fail(409, "That player no longer exists");
      const restore = checkFields(p as unknown as Json, before, after, ["displayName", "country"]);
      await tx.update(players).set(restore).where(eq(players.id, id));
      return;
    }
    case "player.alias_add": {
      const deleted = await tx
        .delete(playerAliases)
        .where(and(eq(playerAliases.playerId, id), eq(playerAliases.alias, String(after.alias))))
        .returning();
      if (!deleted.length) fail(409, CHANGED_SINCE);
      return;
    }
    case "player.alias_remove": {
      const inserted = await tx.insert(playerAliases).values({ playerId: id, alias: String(before.alias) }).onConflictDoNothing().returning();
      if (!inserted.length) fail(409, CHANGED_SINCE);
      return;
    }
    case "hack.create": {
      const [used] = await tx.select({ starId: starHacks.starId }).from(starHacks).where(eq(starHacks.hackId, id)).limit(1);
      if (used) fail(409, "Stars use that hack now. Change them first.");
      const deleted = await tx.delete(hacks).where(eq(hacks.id, id)).returning();
      if (!deleted.length) fail(409, "That hack no longer exists");
      return;
    }
    case "hack.update": {
      const [h] = await tx.select().from(hacks).where(eq(hacks.id, id));
      if (!h) fail(409, "That hack no longer exists");
      const restore = checkFields(h as unknown as Json, before, after, ["abbreviation", "name", "creators", "url"]);
      await tx.update(hacks).set(restore).where(eq(hacks.id, id));
      return;
    }
    case "site_header.update": {
      const slot = String(after.slot);
      if (!isSlot(slot)) fail(409, "That header no longer exists");
      const current = await loadSlot(tx, slot);
      if (!same(current.imageId, after.imageId) || !same(current.focusX, after.focusX) || !same(current.focusY, after.focusY)) fail(409, CHANGED_SINCE);
      const imageId = (before.imageId as number | null) ?? null;
      if (imageId !== null) {
        const [img] = await tx.select({ id: images.id }).from(images).where(eq(images.id, imageId));
        if (!img) fail(409, "The earlier image no longer exists");
      }
      await applySlot(tx, slot, { imageId, focusX: Number(before.focusX ?? 50), focusY: Number(before.focusY ?? 50) }, actorId);
      return;
    }
    case "level_header.update": {
      const level = String(after.level);
      const current = await loadLevelHeader(tx, level);
      if (!same(current.imageId, after.imageId) || !same(current.focusX, after.focusX) || !same(current.focusY, after.focusY)) fail(409, CHANGED_SINCE);
      const imageId = (before.imageId as number | null) ?? null;
      if (imageId !== null) {
        const [img] = await tx.select({ id: images.id }).from(images).where(eq(images.id, imageId));
        if (!img) fail(409, "The earlier image no longer exists");
      }
      await applyLevelHeader(tx, level, { imageId, focusX: Number(before.focusX ?? 50), focusY: Number(before.focusY ?? 50) }, actorId);
      return;
    }
    case "background.create": {
      const deleted = await tx.delete(backgroundSlides).where(eq(backgroundSlides.id, id)).returning();
      if (!deleted.length) fail(409, "That slide was already removed");
      return;
    }
    case "background.update": {
      const current = await loadSlide(tx, id);
      if (!current) fail(409, "That slide no longer exists");
      const restore = checkFields(current as unknown as Json, before, after, ["imageId", "focusX", "focusY", "caption"]);
      if (restore.imageId != null) {
        const [img] = await tx.select({ id: images.id }).from(images).where(eq(images.id, restore.imageId as number));
        if (!img) fail(409, "The earlier image no longer exists");
      }
      await tx.update(backgroundSlides).set(restore).where(eq(backgroundSlides.id, id));
      return;
    }
    case "background.delete": {
      const row = before as typeof backgroundSlides.$inferInsert;
      if (await loadSlide(tx, id)) fail(409, "That slide already exists");
      const [img] = await tx.select({ id: images.id }).from(images).where(eq(images.id, row.imageId));
      if (!img) fail(409, "Its image no longer exists");
      await tx.insert(backgroundSlides).values(row);
      return;
    }
    default:
      fail(400, "This kind of change can't be reverted automatically");
  }
}

export async function revertEntry(db: Db, entryId: number, actorId: number) {
  const [e] = await db.select().from(auditLog).where(eq(auditLog.id, entryId));
  if (!e) fail(404, "History entry not found");
  if (!REVERTABLE.has(e.action)) fail(400, "This kind of change can't be reverted automatically");
  if (e.revertedAt) fail(409, "Already reverted");
  const before = (e.before ? JSON.parse(e.before) : {}) as Json;
  const after = (e.after ? JSON.parse(e.after) : {}) as Json;

  await db.transaction(async (tx) => {
    await undo(tx, e, before, after, actorId);
    await tx.update(auditLog).set({ revertedAt: nowIso(), revertedBy: actorId }).where(eq(auditLog.id, entryId));
    await logAction(tx, actorId, "revert", { type: e.entityType, id: e.entityId }, undefined, {
      revertOf: entryId,
      action: e.action,
      starId: (after.starId ?? before.starId) as number | undefined,
      playerId: (after.playerId ?? before.playerId) as number | undefined,
    });
  });
}

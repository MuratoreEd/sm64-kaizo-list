import type { ActivityItem } from "@kaizo/shared";
import { and, desc, eq, inArray, isNotNull, isNull, min } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { cached } from "../cache";
import type { Db } from "../db/client";
import { auditLog, players, records, stars } from "../db/schema";

const SHOWN = 20;

/**
 * GET /activity: the latest clears, new stars and tier changes, newest first. Read from the history,
 * so it's when they happened on the site; reverted changes and removed stars or clears are left out.
 */
export const activityRoute = new Hono<AppEnv>().get("/", async (c) => {
  c.header("Cache-Control", "public, max-age=60");
  return c.json(await cached(c, "activity", () => loadActivity(c.var.db)));
});

async function loadActivity(db: Db): Promise<ActivityItem[]> {
  const entries = await db
    .select({ action: auditLog.action, entityId: auditLog.entityId, before: auditLog.before, after: auditLog.after, at: auditLog.createdAt })
    .from(auditLog)
    .where(and(inArray(auditLog.action, ["record.create", "star.create", "star.update", "star.consensus"]), isNull(auditLog.revertedAt)))
    .orderBy(desc(auditLog.id))
    .limit(300);

  // A star.update is shown only when it changed the tier; star.consensus is votes moving it. Changes
  // from before the whole-number tiers (decimals like 6.5) are on the old scale, so they're left out.
  const tierChange = (e: (typeof entries)[number]) => {
    const after = JSON.parse(e.after ?? "{}") as Record<string, unknown>;
    const before = JSON.parse(e.before ?? "{}") as Record<string, unknown>;
    const from = before.tier, to = after.tier;
    if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
    return { from: from as number, to: to as number, byVotes: e.action === "star.consensus" };
  };
  const recordIds = entries.filter((e) => e.action === "record.create" && e.entityId).map((e) => e.entityId!);
  const starIds = entries.filter((e) => e.action === "star.create" || (e.action !== "record.create" && tierChange(e))).flatMap((e) => (e.entityId ? [e.entityId] : []));

  const [clearRows, starRows] = await Promise.all([
    recordIds.length
      ? db
          .select({ id: records.id, order: records.completionOrder, star: stars, player: { id: players.id, slug: players.slug, displayName: players.displayName } })
          .from(records)
          .innerJoin(stars, eq(records.starId, stars.id))
          .innerJoin(players, eq(records.playerId, players.id))
          .where(and(inArray(records.id, recordIds), eq(records.status, "approved"), isNull(stars.archivedAt), isNull(players.bannedAt)))
      : [],
    starIds.length ? db.select().from(stars).where(and(inArray(stars.id, starIds), isNull(stars.archivedAt))) : [],
  ]);
  const debuts = await loadDebuts(db, clearRows.map((r) => r.player.id));
  const short = (s: typeof stars.$inferSelect) => ({ slug: s.slug, stage: s.stage, name: s.name, tier: s.tier });
  const clears = new Map(clearRows.map((r) => [r.id, r]));
  const starsById = new Map(starRows.map((s) => [s.id, s]));
  const at = (t: string) => (t.includes("T") ? t : `${t.replace(" ", "T")}Z`); // SQLite timestamps are UTC

  const items: ActivityItem[] = [];
  for (const e of entries) {
    if (items.length >= SHOWN) break;
    if (e.action === "record.create") {
      const r = clears.get(e.entityId!);
      if (r) items.push({ kind: "clear", at: at(e.at), star: short(r.star), player: { slug: r.player.slug, displayName: r.player.displayName }, first: r.order === 1, debut: debuts.has(r.id) });
    } else if (e.action === "star.create") {
      const s = starsById.get(e.entityId!);
      if (s) items.push({ kind: "star", at: at(e.at), star: short(s) });
    } else {
      const t = tierChange(e);
      const s = t && starsById.get(e.entityId!);
      if (t && s && t.from !== t.to) items.push({ kind: "tier", at: at(e.at), star: short(s), ...t });
    }
  }
  return items;
}

/** Clears that put a player on the list for the first time, for players who began with a First Steps star. */
async function loadDebuts(db: Db, playerIds: number[]): Promise<Set<number>> {
  const starters = await db.select({ id: stars.id }).from(stars).where(isNotNull(stars.starterOrder));
  if (!starters.length || !playerIds.length) return new Set();
  const began = await db
    .select({ playerId: records.playerId, first: min(records.id) })
    .from(records)
    .where(and(inArray(records.starId, starters.map((s) => s.id)), inArray(records.playerId, playerIds), eq(records.status, "approved")))
    .groupBy(records.playerId);
  if (!began.length) return new Set();
  const listed = await db
    .select({ playerId: records.playerId, first: min(records.id) })
    .from(records)
    .innerJoin(stars, eq(records.starId, stars.id))
    .where(and(inArray(records.playerId, began.map((b) => b.playerId)), eq(records.status, "approved"), isNull(stars.archivedAt)))
    .groupBy(records.playerId);
  const start = new Map(began.map((b) => [b.playerId, b.first!]));
  return new Set(listed.filter((l) => start.get(l.playerId)! < l.first!).map((l) => l.first!));
}

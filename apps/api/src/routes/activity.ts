import type { ActivityItem } from "@kaizo/shared";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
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
    .where(and(inArray(auditLog.action, ["record.create", "star.create", "star.update"]), isNull(auditLog.revertedAt)))
    .orderBy(desc(auditLog.id))
    .limit(300);

  // A star.update is shown only when it changed the tier.
  const tierChange = (e: (typeof entries)[number]) => {
    const after = JSON.parse(e.after ?? "{}") as Record<string, unknown>;
    if (!("tier" in after)) return null;
    const before = JSON.parse(e.before ?? "{}") as Record<string, unknown>;
    return { from: (before.tier as number | null) ?? null, to: (after.tier as number | null) ?? null };
  };
  const recordIds = entries.filter((e) => e.action === "record.create" && e.entityId).map((e) => e.entityId!);
  const starIds = entries.filter((e) => e.action === "star.create" || (e.action === "star.update" && tierChange(e))).flatMap((e) => (e.entityId ? [e.entityId] : []));

  const [clearRows, starRows] = await Promise.all([
    recordIds.length
      ? db
          .select({ id: records.id, order: records.completionOrder, star: stars, player: { slug: players.slug, displayName: players.displayName } })
          .from(records)
          .innerJoin(stars, eq(records.starId, stars.id))
          .innerJoin(players, eq(records.playerId, players.id))
          .where(and(inArray(records.id, recordIds), eq(records.status, "approved"), isNull(stars.archivedAt), isNull(players.bannedAt)))
      : [],
    starIds.length ? db.select().from(stars).where(and(inArray(stars.id, starIds), isNull(stars.archivedAt))) : [],
  ]);
  const short = (s: typeof stars.$inferSelect) => ({ slug: s.slug, stage: s.stage, name: s.name, position: s.position, tier: s.tier });
  const clears = new Map(clearRows.map((r) => [r.id, r]));
  const starsById = new Map(starRows.map((s) => [s.id, s]));
  const at = (t: string) => (t.includes("T") ? t : `${t.replace(" ", "T")}Z`); // SQLite timestamps are UTC

  const items: ActivityItem[] = [];
  for (const e of entries) {
    if (items.length >= SHOWN) break;
    if (e.action === "record.create") {
      const r = clears.get(e.entityId!);
      if (r) items.push({ kind: "clear", at: at(e.at), star: short(r.star), player: r.player, first: r.order === 1 });
    } else if (e.action === "star.create") {
      const s = starsById.get(e.entityId!);
      if (s) items.push({ kind: "star", at: at(e.at), star: short(s) });
    } else {
      const t = tierChange(e);
      const s = t && starsById.get(e.entityId!);
      if (t && s && t.from !== t.to) items.push({ kind: "tier", at: at(e.at), star: short(s), from: t.from, to: t.to });
    }
  }
  return items;
}

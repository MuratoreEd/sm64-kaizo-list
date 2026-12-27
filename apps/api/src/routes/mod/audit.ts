import type { AuditEntry, AuditPage } from "@kaizo/shared";
import { and, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import type { Db } from "../../db/client";
import { auditLog, hacks, players, records, stars, users } from "../../db/schema";
import { intParam } from "../../http";
import { REVERTABLE, revertEntry } from "../../revert";

const PAGE = 50;
const reverter = alias(users, "reverter");

const jsonField = (field: string, value: number) =>
  or(sql`json_extract(${auditLog.after}, ${"$." + field}) = ${value}`, sql`json_extract(${auditLog.before}, ${"$." + field}) = ${value}`)!;

/** Labels like "Final Tragedy – 120 Coins" or "Pluto" for the entities in a page of entries. */
async function labels(db: Db, entries: { entityType: string; entityId: number | null; before: unknown; after: unknown }[]) {
  const starIds = new Set<number>();
  const playerIds = new Set<number>();
  const hackIds = new Set<number>();
  const userIds = new Set<number>();
  const recordIds = new Set<number>();
  for (const e of entries) {
    const snap = { ...(e.before as object), ...(e.after as object) } as { starId?: number; playerId?: number };
    if (e.entityId == null) continue;
    if (e.entityType === "star") starIds.add(e.entityId);
    if (e.entityType === "player") playerIds.add(e.entityId);
    if (e.entityType === "hack") hackIds.add(e.entityId);
    if (e.entityType === "user") userIds.add(e.entityId);
    if (e.entityType === "record") {
      recordIds.add(e.entityId);
      if (snap.starId) starIds.add(snap.starId);
      if (snap.playerId) playerIds.add(snap.playerId);
    }
  }
  const recordRows = recordIds.size
    ? await db.select({ id: records.id, starId: records.starId, playerId: records.playerId }).from(records).where(inArray(records.id, [...recordIds]))
    : [];
  for (const r of recordRows) {
    starIds.add(r.starId);
    playerIds.add(r.playerId);
  }
  const [s, p, h, u] = await Promise.all([
    starIds.size ? db.select({ id: stars.id, stage: stars.stage, name: stars.name }).from(stars).where(inArray(stars.id, [...starIds])) : [],
    playerIds.size ? db.select({ id: players.id, name: players.displayName }).from(players).where(inArray(players.id, [...playerIds])) : [],
    hackIds.size ? db.select({ id: hacks.id, name: hacks.abbreviation }).from(hacks).where(inArray(hacks.id, [...hackIds])) : [],
    userIds.size ? db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, [...userIds])) : [],
  ]);
  const starName = new Map(s.map((x) => [x.id, `${x.stage} – ${x.name}`]));
  const playerName = new Map(p.map((x) => [x.id, x.name]));
  const hackName = new Map(h.map((x) => [x.id, x.name]));
  const userName = new Map(u.map((x) => [x.id, x.name]));
  const recordById = new Map(recordRows.map((r) => [r.id, r]));

  return (e: (typeof entries)[number]): string | null => {
    if (e.entityId == null) return null;
    switch (e.entityType) {
      case "star":
        return starName.get(e.entityId) ?? null;
      case "player":
        return playerName.get(e.entityId) ?? (e.before as { source?: { displayName?: string } })?.source?.displayName ?? null;
      case "hack":
        return hackName.get(e.entityId) ?? (e.before as { hack?: { abbreviation?: string } })?.hack?.abbreviation ?? null;
      case "user":
        return userName.get(e.entityId) ?? null;
      case "record": {
        const snap = { ...(e.before as object), ...(e.after as object) } as { starId?: number; playerId?: number };
        const live = recordById.get(e.entityId);
        const starId = live?.starId ?? snap.starId;
        const playerId = live?.playerId ?? snap.playerId;
        const parts = [playerId ? playerName.get(playerId) : null, starId ? starName.get(starId) : null].filter(Boolean);
        return parts.length ? parts.join(" on ") : null;
      }
      default:
        return null;
    }
  };
}

export const modAuditRoute = new Hono<AppEnv>()
  .get("/", async (c) => {
    const db = c.var.db;
    const q = c.req.query();
    const filters: SQL[] = [];
    if (q.star) {
      const starId = Number(q.star);
      filters.push(
        or(
          and(eq(auditLog.entityType, "star"), eq(auditLog.entityId, starId)),
          and(inArray(auditLog.entityType, ["record"]), jsonField("starId", starId)),
          and(eq(auditLog.action, "revert"), jsonField("starId", starId)),
        )!,
      );
    } else if (q.player) {
      const playerId = Number(q.player);
      filters.push(
        or(
          and(eq(auditLog.entityType, "player"), eq(auditLog.entityId, playerId)),
          and(eq(auditLog.entityType, "record"), jsonField("playerId", playerId)),
        )!,
      );
    } else if (q.entityType) {
      filters.push(eq(auditLog.entityType, q.entityType));
      if (q.entityId) filters.push(eq(auditLog.entityId, Number(q.entityId)));
    }
    if (q.cursor) filters.push(lt(auditLog.id, Number(q.cursor)));

    const rows = await db
      .select({ entry: auditLog, actor: { id: users.id, displayName: users.displayName }, reverter: { id: reverter.id, displayName: reverter.displayName } })
      .from(auditLog)
      .leftJoin(users, eq(auditLog.userId, users.id))
      .leftJoin(reverter, eq(auditLog.revertedBy, reverter.id))
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(auditLog.id))
      .limit(PAGE + 1);

    const page = rows.slice(0, PAGE).map(({ entry, actor, reverter: rev }) => ({
      entry,
      actor: actor?.id ? actor : null,
      reverter: rev?.id ? rev : null,
      before: entry.before ? (JSON.parse(entry.before) as Record<string, unknown>) : null,
      after: entry.after ? (JSON.parse(entry.after) as Record<string, unknown>) : null,
    }));
    const labelFor = await labels(
      db,
      page.map((p) => ({ entityType: p.entry.entityType, entityId: p.entry.entityId, before: p.before, after: p.after })),
    );

    const body: AuditPage = {
      entries: page.map(({ entry, actor, reverter: rev, before, after }): AuditEntry => ({
        id: entry.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        before,
        after,
        createdAt: entry.createdAt,
        actor,
        revertable: REVERTABLE.has(entry.action) && !entry.revertedAt,
        revertedAt: entry.revertedAt,
        revertedBy: rev,
        entityLabel: labelFor({ entityType: entry.entityType, entityId: entry.entityId, before, after }),
      })),
      nextCursor: rows.length > PAGE ? page[page.length - 1]!.entry.id : null,
    };
    return c.json(body);
  })

  .post("/:id/revert", async (c) => {
    await revertEntry(c.var.db, intParam(c, "id"), c.var.user!.id);
    return c.json({ ok: true });
  });

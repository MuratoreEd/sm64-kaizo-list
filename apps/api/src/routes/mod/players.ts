import { hasRole, type BannedPlayer } from "@kaizo/shared";
import { and, count, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { claimRequests, playerAliases, players, records, users } from "../../db/schema";
import { fail, intParam, jsonBody, nowIso } from "../../http";
import { uniqueSlug } from "../../slug";
import { recount } from "../../votes";
import { diff, id, text, type Tx } from "./common";

export async function createPlayer(tx: Tx, actorId: number, displayName: string, country: string | null) {
  const [dupe] = await tx.select({ id: players.id }).from(players).where(eq(players.displayName, displayName));
  if (dupe) fail(409, `A player named "${displayName}" already exists. Pick them instead.`);
  const slug = await uniqueSlug(displayName, "player", async (s) =>
    (await tx.select({ id: players.id }).from(players).where(eq(players.slug, s))).length > 0,
  );
  const [player] = await tx.insert(players).values({ displayName, country, slug }).returning();
  await logAction(tx, actorId, "player.create", { type: "player", id: player!.id }, undefined, player);
  return player!;
}

export const modPlayersRoute = new Hono<AppEnv>()
  /** Banned players, most recently banned first. */
  .get("/banned", async (c) => {
    const db = c.var.db;
    const rows = await db
      .select({ player: players, by: { id: users.id, displayName: users.displayName } })
      .from(players)
      .leftJoin(users, eq(players.bannedBy, users.id))
      .where(isNotNull(players.bannedAt))
      .orderBy(desc(players.bannedAt));
    const ids = rows.map((r) => r.player.id);
    const clearRows = ids.length
      ? await db
          .select({ playerId: records.playerId, n: count() })
          .from(records)
          .where(and(inArray(records.playerId, ids), eq(records.status, "approved")))
          .groupBy(records.playerId)
      : [];
    const clears = new Map(clearRows.map((r) => [r.playerId, r.n]));
    const body: BannedPlayer[] = rows.map(({ player: p, by }) => ({
      id: p.id,
      slug: p.slug,
      displayName: p.displayName,
      country: p.country,
      ban: { at: p.bannedAt!, reason: p.banReason, by: by?.id ? by : null },
      clears: clears.get(p.id) ?? 0,
    }));
    return c.json(body);
  })

  /**
   * Ban { reason }: hides the player's clears everywhere (star pages, leaderboards, activity, their
   * page) and stops their account submitting. Nothing is deleted, so unbanning brings it all back.
   * Players linked to a mod or admin account can only be banned by an admin.
   */
  .post("/:id/ban", async (c) => {
    const actor = c.var.user!;
    const playerId = intParam(c, "id");
    const reason = text(await jsonBody(c), "reason", { max: 500 });
    const db = c.var.db;
    const [p] = await db.select().from(players).where(eq(players.id, playerId));
    if (!p) fail(404, "Player not found");
    if (p.bannedAt) fail(409, "That player is already banned");
    const [account] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.playerId, playerId));
    if (account?.id === actor.id) fail(400, "You can't ban yourself");
    if (account && hasRole(account.role, "mod") && !hasRole(actor.role, "admin")) fail(403, "Only an admin can ban a mod's player");
    const bannedAt = nowIso();
    await db.transaction(async (tx) => {
      await tx.update(players).set({ bannedAt, banReason: reason, bannedBy: actor.id }).where(eq(players.id, playerId));
      await logAction(tx, actor.id, "player.ban", { type: "player", id: playerId }, undefined, { reason });
      // A banned player's votes and clears stop counting.
      await recount(tx, { playerIds: [playerId] }, actor.id);
    });
    return c.json({ ok: true });
  })

  .post("/:id/unban", async (c) => {
    const actor = c.var.user!;
    const playerId = intParam(c, "id");
    const db = c.var.db;
    const [p] = await db.select().from(players).where(eq(players.id, playerId));
    if (!p) fail(404, "Player not found");
    if (!p.bannedAt) fail(409, "That player isn't banned");
    await db.transaction(async (tx) => {
      await tx.update(players).set({ bannedAt: null, banReason: null, bannedBy: null }).where(eq(players.id, playerId));
      await logAction(tx, actor.id, "player.unban", { type: "player", id: playerId }, { reason: p.banReason, bannedAt: p.bannedAt }, undefined);
      await recount(tx, { playerIds: [playerId] }, actor.id);
    });
    return c.json({ ok: true });
  })

  .post("/", async (c) => {
    const body = await jsonBody(c);
    const name = text(body, "displayName", { max: 60, required: true })!;
    const country = text(body, "country", { max: 40 });
    const player = await createPlayer(c.var.db, c.var.user!.id, name, country);
    return c.json(player, 201);
  })

  .patch("/:id", async (c) => {
    const actor = c.var.user!;
    const playerId = intParam(c, "id");
    const body = await jsonBody(c);
    const db = c.var.db;
    const [p] = await db.select().from(players).where(eq(players.id, playerId));
    if (!p) fail(404, "Player not found");
    const patch: { displayName?: string; country?: string | null } = {};
    if ("displayName" in body) patch.displayName = text(body, "displayName", { max: 60, required: true })!;
    if ("country" in body) patch.country = text(body, "country", { max: 40 });
    if (patch.displayName && patch.displayName !== p.displayName) {
      const [dupe] = await db.select({ id: players.id }).from(players).where(eq(players.displayName, patch.displayName));
      if (dupe) fail(409, `Another player is already called "${patch.displayName}". Merge them instead?`);
    }
    const { before, after, changed } = diff({ displayName: p.displayName, country: p.country }, patch);
    if (!changed) return c.json(p);
    const [updated] = await db.update(players).set(after).where(eq(players.id, playerId)).returning();
    await logAction(db, actor.id, "player.update", { type: "player", id: playerId }, before, after);
    return c.json(updated);
  })

  .post("/:id/aliases", async (c) => {
    const playerId = intParam(c, "id");
    const alias = text(await jsonBody(c), "alias", { max: 60, required: true })!;
    const db = c.var.db;
    const [p] = await db.select({ id: players.id }).from(players).where(eq(players.id, playerId));
    if (!p) fail(404, "Player not found");
    const inserted = await db.insert(playerAliases).values({ playerId, alias }).onConflictDoNothing().returning();
    if (inserted.length) await logAction(db, c.var.user!.id, "player.alias_add", { type: "player", id: playerId }, undefined, { alias });
    return c.json({ ok: true });
  })

  .post("/:id/aliases/remove", async (c) => {
    const playerId = intParam(c, "id");
    const alias = text(await jsonBody(c), "alias", { max: 60, required: true })!;
    const db = c.var.db;
    const deleted = await db
      .delete(playerAliases)
      .where(and(eq(playerAliases.playerId, playerId), eq(playerAliases.alias, alias)))
      .returning();
    if (deleted.length) await logAction(db, c.var.user!.id, "player.alias_remove", { type: "player", id: playerId }, { alias }, undefined);
    return c.json({ ok: true });
  })

  /**
   * Merge this player INTO another: clears, old names, claims and a linked account move over,
   * then this player is deleted. Where both cleared the same star, the earlier clear is kept.
   * Logged with a full snapshot, but not revertable.
   */
  .post("/:id/merge", async (c) => {
    const actor = c.var.user!;
    const sourceId = intParam(c, "id");
    const targetId = id(await jsonBody(c), "intoPlayerId");
    if (sourceId === targetId) fail(400, "Pick a different player to merge into");
    const db = c.var.db;
    const [source] = await db.select().from(players).where(eq(players.id, sourceId));
    const [target] = await db.select().from(players).where(eq(players.id, targetId));
    if (!source || !target) fail(404, "Player not found");
    const linked = await db.select({ id: users.id, playerId: users.playerId }).from(users).where(inArray(users.playerId, [sourceId, targetId]));
    if (linked.length > 1) fail(409, "Both players are linked to accounts. Unlink one account first.");

    await db.transaction(async (tx) => {
      const sourceRecords = await tx.select().from(records).where(eq(records.playerId, sourceId));
      const targetRecords = await tx.select().from(records).where(eq(records.playerId, targetId));
      const sourceAliases = (await tx.select().from(playerAliases).where(eq(playerAliases.playerId, sourceId))).map((a) => a.alias);
      const droppedRecords: number[] = [];

      for (const r of sourceRecords) {
        const clash = targetRecords.find((t) => t.starId === r.starId);
        if (!clash) continue;
        const sourceFirst = (r.completionOrder ?? Infinity) < (clash.completionOrder ?? Infinity);
        const drop = sourceFirst ? clash : r;
        await tx.delete(records).where(eq(records.id, drop.id));
        droppedRecords.push(drop.id);
      }
      await tx.update(records).set({ playerId: targetId }).where(eq(records.playerId, sourceId));

      const newAliases = [...new Set([source.displayName, ...sourceAliases])].filter((a) => a !== target.displayName);
      if (newAliases.length) {
        await tx.insert(playerAliases).values(newAliases.map((alias) => ({ playerId: targetId, alias }))).onConflictDoNothing();
      }
      await tx.update(claimRequests).set({ playerId: targetId }).where(eq(claimRequests.playerId, sourceId));
      await tx.update(users).set({ playerId: targetId }).where(eq(users.playerId, sourceId));
      await tx.delete(players).where(eq(players.id, sourceId));

      await logAction(
        tx,
        actor.id,
        "player.merge",
        { type: "player", id: targetId },
        { source, sourceAliases, sourceRecords, droppedRecords },
        { intoPlayerId: targetId, intoName: target.displayName },
      );
      // The merged player's clears and votes now count together.
      await recount(tx, { playerIds: [targetId] }, actor.id);
    });
    return c.json({ ok: true, slug: target.slug });
  });

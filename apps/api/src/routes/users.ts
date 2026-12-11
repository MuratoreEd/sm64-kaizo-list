import type { Role, UserSummary } from "@kaizo/shared";
import { desc, eq, inArray, like, or } from "drizzle-orm";
import { Hono } from "hono";
import { listUnchanged } from "../cache";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { requireRole } from "../auth/session";
import type { Db } from "../db/client";
import { players, userIdentities, users } from "../db/schema";
import { fail, intParam, jsonBody } from "../http";
import { recount } from "../votes";

async function summarize(db: Db, ids: number[]): Promise<UserSummary[]> {
  if (!ids.length) return [];
  const [rows, identities] = await Promise.all([
    db
      .select({ user: users, player: players })
      .from(users)
      .leftJoin(players, eq(users.playerId, players.id))
      .where(inArray(users.id, ids))
      .orderBy(desc(users.createdAt)),
    db.select().from(userIdentities).where(inArray(userIdentities.userId, ids)),
  ]);
  return rows.map(({ user, player }) => ({
    id: user.id,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    role: user.role,
    createdAt: user.createdAt,
    player: player ? { id: player.id, slug: player.slug, displayName: player.displayName, country: player.country } : null,
    identities: identities
      .filter((i) => i.userId === user.id)
      .map((i) => ({ provider: i.provider, username: i.providerUsername, linkedAt: i.linkedAt })),
  }));
}

/** Mods can view accounts and link them to players; only admins change roles. */
export const usersRoute = new Hono<AppEnv>()
  .use("*", requireRole("mod"))
  .get("/", async (c) => {
    const q = (c.req.query("search") ?? "").trim();
    const db = c.var.db;
    const pattern = `%${q}%`;
    const matches = q
      ? await db
          .selectDistinct({ id: users.id })
          .from(users)
          .leftJoin(userIdentities, eq(userIdentities.userId, users.id))
          .leftJoin(players, eq(users.playerId, players.id))
          .where(or(like(users.displayName, pattern), like(userIdentities.providerUsername, pattern), like(players.displayName, pattern)))
          .limit(100)
      : await db.select({ id: users.id }).from(users).orderBy(desc(users.createdAt)).limit(100);
    return c.json(await summarize(db, matches.map((m) => m.id)));
  })

  .patch("/:id", async (c) => {
    const actor = c.var.user!;
    const id = intParam(c, "id");
    const body = await jsonBody(c);
    // A role change alone touches nothing stored; linking a player changes who's "claimed" and whose votes count.
    if (!("playerId" in body)) listUnchanged(c);
    const db = c.var.db;
    const [target] = await db.select().from(users).where(eq(users.id, id));
    if (!target) fail(404, "User not found");

    if ("role" in body) {
      const role = body.role as Role;
      if (!["user", "mod", "admin"].includes(role)) fail(400, "Invalid role");
      if (actor.role !== "admin") fail(403, "Only admins can change roles");
      if (target.id === actor.id) fail(400, "You can't change your own role");
      if (role !== target.role) {
        await db.update(users).set({ role }).where(eq(users.id, id));
        await logAction(db, actor.id, "role.set", { type: "user", id }, { role: target.role }, { role });
      }
    }

    if ("playerId" in body) {
      const playerId = body.playerId === null ? null : Number(body.playerId);
      if (playerId !== null && !Number.isInteger(playerId)) fail(400, "Invalid playerId");
      if (playerId !== null) {
        const [player] = await db.select({ id: players.id }).from(players).where(eq(players.id, playerId));
        if (!player) fail(404, "Player not found");
        const [owner] = await db.select({ id: users.id, displayName: users.displayName }).from(users).where(eq(users.playerId, playerId));
        if (owner && owner.id !== id) fail(409, `That player is already linked to ${owner.displayName}. Unlink them first.`);
      }
      if (playerId !== target.playerId) {
        await db.transaction(async (tx) => {
          await tx.update(users).set({ playerId }).where(eq(users.id, id));
          await logAction(tx, actor.id, playerId ? "user.link_player" : "user.unlink_player", { type: "user", id }, { playerId: target.playerId }, { playerId });
          // The account's votes now count (or stop counting) with another player's clears.
          await recount(tx, { playerIds: [playerId ?? 0, target.playerId ?? 0], userIds: [id] }, actor.id);
        });
      }
    }

    const [summary] = await summarize(db, [id]);
    return c.json(summary);
  });

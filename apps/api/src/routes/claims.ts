import { hasRole, type ClaimForReview, type ClaimStatus, type PlayerSummary } from "@kaizo/shared";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { Hono } from "hono";
import { listUnchanged } from "../cache";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { requireRole, requireUser } from "../auth/session";
import { claimRequests, players, records, userIdentities, users } from "../db/schema";
import { fail, intParam, jsonBody, nowIso } from "../http";
import { loadMe } from "./auth";
import { suggestPlayers } from "../claimMatch";
import { playerNames, toSummary } from "./players";
import { recount } from "../votes";

export const claimsRoute = new Hono<AppEnv>()
  /** Players whose names look like this account's names, for the "claim your player" prompt. */
  .get("/suggestions", async (c) => {
    const user = requireUser(c.var.user);
    const db = c.var.db;
    const [[me], identities] = await Promise.all([
      db.select({ displayName: users.displayName, playerId: users.playerId }).from(users).where(eq(users.id, user.id)),
      db.select({ username: userIdentities.providerUsername }).from(userIdentities).where(eq(userIdentities.userId, user.id)),
    ]);
    if (!me || me.playerId) return c.json([] as PlayerSummary[]);
    const names = [me.displayName, ...identities.flatMap((i) => (i.username ? [i.username] : []))];
    return c.json(suggestPlayers(names, await playerNames(c)).map(toSummary) satisfies PlayerSummary[]);
  })

  /** "I am this player." */
  .post("/", async (c) => {
    listUnchanged(c); // waits for a mod; nothing on the list changes
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    const playerId = Number(body.playerId);
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;
    if (!Number.isInteger(playerId)) fail(400, "playerId is required");
    const db = c.var.db;

    const [me] = await db.select({ playerId: users.playerId }).from(users).where(eq(users.id, user.id));
    if (me?.playerId) fail(400, "Your account is already linked to a player");
    const [player] = await db.select({ id: players.id }).from(players).where(eq(players.id, playerId));
    if (!player) fail(404, "Player not found");
    const [pending] = await db
      .select({ id: claimRequests.id })
      .from(claimRequests)
      .where(and(eq(claimRequests.userId, user.id), eq(claimRequests.status, "pending")));
    if (pending) fail(409, "You already have a pending claim. Cancel it first.");

    const [claim] = await db.insert(claimRequests).values({ userId: user.id, playerId, note }).returning({ id: claimRequests.id });
    await logAction(db, user.id, "claim.create", { type: "claim", id: claim!.id }, undefined, { playerId, note });
    return c.json(await loadMe(db, user.id), 201);
  })

  /** Cancel your own pending claim. */
  .delete("/:id", async (c) => {
    listUnchanged(c); // waits for a mod; nothing on the list changes
    const user = requireUser(c.var.user);
    const id = intParam(c, "id");
    const db = c.var.db;
    const deleted = await db
      .delete(claimRequests)
      .where(and(eq(claimRequests.id, id), eq(claimRequests.userId, user.id), eq(claimRequests.status, "pending")))
      .returning({ id: claimRequests.id });
    if (!deleted.length) fail(404, "No pending claim with that id");
    return c.json(await loadMe(db, user.id));
  })

  .get("/", requireRole("mod"), async (c) => {
    const status = (c.req.query("status") ?? "pending") as ClaimStatus;
    if (!["pending", "approved", "rejected"].includes(status)) fail(400, "Invalid status");
    const db = c.var.db;
    const rows = await db
      .select({ claim: claimRequests, player: players, user: users })
      .from(claimRequests)
      .innerJoin(players, eq(claimRequests.playerId, players.id))
      .innerJoin(users, eq(claimRequests.userId, users.id))
      .where(eq(claimRequests.status, status))
      .orderBy(status === "pending" ? claimRequests.createdAt : desc(claimRequests.decidedAt))
      .limit(100);
    if (!rows.length) return c.json([]);

    const playerIds = [...new Set(rows.map((r) => r.player.id))];
    const userIds = [...new Set(rows.map((r) => r.user.id))];
    const [clearRows, identityRows, ownerRows] = await Promise.all([
      db
        .select({ playerId: records.playerId, n: count() })
        .from(records)
        .where(and(inArray(records.playerId, playerIds), eq(records.status, "approved")))
        .groupBy(records.playerId),
      db.select().from(userIdentities).where(inArray(userIdentities.userId, userIds)),
      db.select({ id: users.id, displayName: users.displayName, playerId: users.playerId }).from(users).where(inArray(users.playerId, playerIds)),
    ]);
    const clears = new Map(clearRows.map((r) => [r.playerId, r.n]));

    const body: ClaimForReview[] = rows.map(({ claim, player, user }) => {
      const owner = ownerRows.find((o) => o.playerId === player.id && o.id !== user.id);
      return {
        id: claim.id,
        status: claim.status,
        note: claim.note,
        createdAt: claim.createdAt,
        decidedAt: claim.decidedAt,
        player: { id: player.id, slug: player.slug, displayName: player.displayName, country: player.country },
        user: {
          id: user.id,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          identities: identityRows
            .filter((i) => i.userId === user.id)
            .map((i) => ({ provider: i.provider, username: i.providerUsername, linkedAt: i.linkedAt })),
        },
        playerClearCount: clears.get(player.id) ?? 0,
        currentOwner: owner ? { id: owner.id, displayName: owner.displayName } : null,
      };
    });
    return c.json(body);
  })

  .post("/:id/approve", requireRole("mod"), async (c) => {
    const mod = c.var.user!;
    const id = intParam(c, "id");
    const db = c.var.db;
    const [claim] = await db.select().from(claimRequests).where(eq(claimRequests.id, id));
    if (!claim || claim.status !== "pending") fail(404, "No pending claim with that id");
    if (claim.userId === mod.id && !hasRole(mod.role, "admin")) fail(403, "Another mod has to approve your own claim");

    await db.transaction(async (tx) => {
      // Take the claim first: if another mod decided it meanwhile, this matches nothing and stops.
      const taken = await tx
        .update(claimRequests)
        .set({ status: "approved", decidedBy: mod.id, decidedAt: nowIso() })
        .where(and(eq(claimRequests.id, id), eq(claimRequests.status, "pending")))
        .returning({ id: claimRequests.id });
      if (!taken.length) fail(409, "Another mod has just decided this claim");
      // Whoever held this player before loses it.
      const previous = await tx
        .update(users)
        .set({ playerId: null })
        .where(and(eq(users.playerId, claim.playerId), ne(users.id, claim.userId)))
        .returning({ id: users.id });
      for (const p of previous) {
        await logAction(tx, mod.id, "user.unlink_player", { type: "user", id: p.id }, { playerId: claim.playerId }, { playerId: null, reason: `claim ${id}` });
      }
      const [before] = await tx.select({ playerId: users.playerId }).from(users).where(eq(users.id, claim.userId));
      await tx.update(users).set({ playerId: claim.playerId }).where(eq(users.id, claim.userId));
      // Other pending claims for the same player, or by the same user, are now moot.
      const moot = await tx
        .update(claimRequests)
        .set({ status: "rejected", decidedBy: mod.id, decidedAt: nowIso(), note: "Closed: another claim was approved" })
        .where(and(eq(claimRequests.status, "pending"), eq(claimRequests.playerId, claim.playerId)))
        .returning({ id: claimRequests.id });
      await logAction(tx, mod.id, "claim.approve", { type: "claim", id }, { playerId: before?.playerId ?? null }, {
        userId: claim.userId,
        playerId: claim.playerId,
        closedClaims: moot.map((m) => m.id),
      });
      // The claimer's votes now count with this player's clears; the previous holder's stop counting.
      await recount(tx, { playerIds: [claim.playerId, before?.playerId ?? 0], userIds: [claim.userId, ...previous.map((p) => p.id)] }, mod.id);
    });
    return c.json({ ok: true });
  })

  .post("/:id/reject", requireRole("mod"), async (c) => {
    listUnchanged(c); // a rejected claim links nobody
    const mod = c.var.user!;
    const id = intParam(c, "id");
    const body = await c.req.json().catch(() => ({}));
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) || null : null;
    const db = c.var.db;
    const updated = await db
      .update(claimRequests)
      .set({ status: "rejected", decidedBy: mod.id, decidedAt: nowIso() })
      .where(and(eq(claimRequests.id, id), eq(claimRequests.status, "pending")))
      .returning();
    if (!updated.length) fail(404, "No pending claim with that id");
    await logAction(db, mod.id, "claim.reject", { type: "claim", id }, undefined, { reason });
    return c.json({ ok: true });
  });

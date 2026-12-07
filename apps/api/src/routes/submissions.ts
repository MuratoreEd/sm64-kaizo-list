import { hasRole, type Submission, type SubmissionForReview, type SubmissionStatus } from "@kaizo/shared";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { requireRole, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { claimRequests, playerAliases, players, records, stars, submissions, userIdentities, users } from "../db/schema";
import { fail, intParam, jsonBody, nowIso } from "../http";
import { date, text, url } from "./mod/common";
import { createPlayer } from "./mod/players";

/** Keeps one account from flooding the queue. */
const MAX_PENDING = 25;

const decider = alias(users, "decider");

/** Player whose name or old name matches, case-insensitively. */
async function findPlayerByName(db: Db, name: string) {
  const lower = name.toLowerCase();
  const [byName] = await db
    .select({ id: players.id, displayName: players.displayName })
    .from(players)
    .where(sql`lower(${players.displayName}) = ${lower}`)
    .limit(1);
  if (byName) return byName;
  const [byAlias] = await db
    .select({ id: players.id, displayName: players.displayName })
    .from(playerAliases)
    .innerJoin(players, eq(playerAliases.playerId, players.id))
    .where(sql`lower(${playerAliases.alias}) = ${lower}`)
    .limit(1);
  return byAlias ?? null;
}

type Row = { sub: typeof submissions.$inferSelect; star: typeof stars.$inferSelect };

function toSubmission({ sub, star }: Row): Submission {
  return {
    id: sub.id,
    status: sub.status,
    star: { id: star.id, slug: star.slug, stage: star.stage, name: star.name, position: star.position, tier: star.tier },
    newPlayerName: sub.newPlayerName,
    videoUrl: sub.videoUrl,
    achievedAt: sub.achievedAt,
    note: sub.note,
    reason: sub.reason,
    createdAt: sub.createdAt,
    decidedAt: sub.decidedAt,
  };
}

export const submissionsRoute = new Hono<AppEnv>()
  /** Submit a clear. */
  .post("/", async (c) => {
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    const starId = Number(body.starId);
    if (!Number.isInteger(starId)) fail(400, "Pick a star");
    const videoUrl = url(body, "videoUrl") ?? fail(400, "A video link is required");
    const achievedAt = date(body, "achievedAt");
    const note = text(body, "note", { max: 500 });
    const db = c.var.db;

    const [star] = await db.select({ id: stars.id, archivedAt: stars.archivedAt }).from(stars).where(eq(stars.id, starId));
    if (!star || star.archivedAt) fail(404, "Star not found");
    const [account] = await db.select({ playerId: users.playerId }).from(users).where(eq(users.id, user.id));
    const playerId = account?.playerId ?? null;

    let newPlayerName: string | null = null;
    if (playerId) {
      const [dup] = await db.select({ id: records.id }).from(records).where(and(eq(records.starId, starId), eq(records.playerId, playerId)));
      if (dup) fail(409, "You already have a clear on this star");
    } else {
      const [claim] = await db
        .select({ id: claimRequests.id })
        .from(claimRequests)
        .where(and(eq(claimRequests.userId, user.id), eq(claimRequests.status, "pending")));
      if (claim) fail(409, "Your player claim is still waiting for a mod. You can submit once it's approved.");
      newPlayerName = text(body, "newPlayerName", { max: 60, required: true });
      const existing = await findPlayerByName(db, newPlayerName!);
      if (existing)
        fail(409, `“${existing.displayName}” is already on the list. If that's you, claim that player from your account page first.`);
    }

    const [{ n: pendingCount }] = (await db
      .select({ n: count() })
      .from(submissions)
      .where(and(eq(submissions.userId, user.id), eq(submissions.status, "pending")))) as [{ n: number }];
    if (pendingCount >= MAX_PENDING) fail(429, `You have ${MAX_PENDING} submissions waiting already. Wait for a mod to review them.`);
    const [same] = await db
      .select({ id: submissions.id })
      .from(submissions)
      .where(and(eq(submissions.userId, user.id), eq(submissions.starId, starId), eq(submissions.status, "pending")));
    if (same) fail(409, "You already submitted a clear for this star. It's waiting for a mod.");

    const [sub] = await db
      .insert(submissions)
      .values({ userId: user.id, starId, newPlayerName, videoUrl, achievedAt, note })
      .returning({ id: submissions.id });
    await logAction(db, user.id, "submission.create", { type: "submission", id: sub!.id }, undefined, { starId, playerId, newPlayerName, videoUrl });
    return c.json({ id: sub!.id }, 201);
  })

  /** Your own submissions, newest first. */
  .get("/mine", async (c) => {
    const user = requireUser(c.var.user);
    const rows = await c.var.db
      .select({ sub: submissions, star: stars })
      .from(submissions)
      .innerJoin(stars, eq(submissions.starId, stars.id))
      .where(eq(submissions.userId, user.id))
      .orderBy(desc(submissions.id))
      .limit(200);
    return c.json(rows.map(toSubmission));
  })

  /** Withdraw your own pending submission. */
  .delete("/:id", async (c) => {
    const user = requireUser(c.var.user);
    const id = intParam(c, "id");
    const deleted = await c.var.db
      .delete(submissions)
      .where(and(eq(submissions.id, id), eq(submissions.userId, user.id), eq(submissions.status, "pending")))
      .returning({ id: submissions.id });
    if (!deleted.length) fail(404, "No pending submission with that id");
    return c.body(null, 204);
  })

  // ---------- mods ----------

  .get("/", requireRole("mod"), async (c) => {
    const status = (c.req.query("status") ?? "pending") as SubmissionStatus;
    if (!["pending", "approved", "rejected"].includes(status)) fail(400, "Invalid status");
    const db = c.var.db;
    const rows = await db
      .select({ sub: submissions, star: stars, user: users, player: players, decider: { id: decider.id, displayName: decider.displayName } })
      .from(submissions)
      .innerJoin(stars, eq(submissions.starId, stars.id))
      .innerJoin(users, eq(submissions.userId, users.id))
      .leftJoin(players, eq(users.playerId, players.id))
      .leftJoin(decider, eq(submissions.decidedBy, decider.id))
      .where(eq(submissions.status, status))
      .orderBy(status === "pending" ? submissions.id : desc(submissions.decidedAt))
      .limit(100);
    const userIds = [...new Set(rows.map((r) => r.user.id))];
    const identities = userIds.length ? await db.select().from(userIdentities).where(inArray(userIdentities.userId, userIds)) : [];

    const body: SubmissionForReview[] = rows.map((r) => ({
      ...toSubmission(r),
      user: {
        id: r.user.id,
        displayName: r.user.displayName,
        avatarUrl: r.user.avatarUrl,
        identities: identities
          .filter((i) => i.userId === r.user.id)
          .map((i) => ({ provider: i.provider, username: i.providerUsername, linkedAt: i.linkedAt })),
      },
      player: r.player ? { id: r.player.id, slug: r.player.slug, displayName: r.player.displayName, country: r.player.country } : null,
      decidedBy: r.decider?.id ? r.decider : null,
    }));
    return c.json(body);
  })

  .get("/pending-count", requireRole("mod"), async (c) => {
    const [{ n }] = (await c.var.db.select({ n: count() }).from(submissions).where(eq(submissions.status, "pending"))) as [{ n: number }];
    return c.json({ count: n });
  })

  /**
   * Approve: adds the clear to the star (last in completion order). For a submitter not yet on
   * the list, creates their player (or uses `playerId` if the mod picks an existing one) and
   * links their account to it.
   */
  .post("/:id/approve", requireRole("mod"), async (c) => {
    const mod = c.var.user!;
    const id = intParam(c, "id");
    const body = await c.req.json().catch(() => ({}));
    const db = c.var.db;
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, id));
    if (!sub || sub.status !== "pending") fail(404, "No pending submission with that id");
    if (sub.userId === mod.id && !hasRole(mod.role, "admin")) fail(403, "Another mod has to approve your own submission");

    const recordId = await db.transaction(async (tx) => {
      const [account] = await tx.select({ playerId: users.playerId }).from(users).where(eq(users.id, sub.userId));
      let playerId = account?.playerId ?? null;
      if (!playerId) {
        const chosen = Number(body?.playerId);
        if (Number.isInteger(chosen) && chosen > 0) {
          const [p] = await tx.select({ id: players.id }).from(players).where(eq(players.id, chosen));
          if (!p) fail(404, "Player not found");
          const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.playerId, chosen));
          if (owner) fail(409, "That player is already linked to another account");
          playerId = chosen;
        } else {
          playerId = (await createPlayer(tx, mod.id, sub.newPlayerName ?? fail(400, "Pick a player for this submission"), null)).id;
        }
        await tx.update(users).set({ playerId }).where(eq(users.id, sub.userId));
        await logAction(tx, mod.id, "user.link_player", { type: "user", id: sub.userId }, { playerId: null }, { playerId, reason: `submission ${id}` });
      }

      const [dup] = await tx.select({ id: records.id }).from(records).where(and(eq(records.starId, sub.starId), eq(records.playerId, playerId)));
      if (dup) fail(409, "That player already has a clear on this star. Reject this submission instead.");
      const [{ maxOrder }] = (await tx
        .select({ maxOrder: sql<number>`coalesce(max(${records.completionOrder}), 0)` })
        .from(records)
        .where(eq(records.starId, sub.starId))) as [{ maxOrder: number }];
      const [record] = await tx
        .insert(records)
        .values({
          starId: sub.starId,
          playerId,
          videoUrl: sub.videoUrl,
          achievedAt: sub.achievedAt,
          completionOrder: maxOrder + 1,
          status: "approved",
          verifiedBy: mod.id,
        })
        .returning();
      await logAction(tx, mod.id, "record.create", { type: "record", id: record!.id }, undefined, record);
      await tx.update(submissions).set({ status: "approved", decidedBy: mod.id, decidedAt: nowIso(), recordId: record!.id }).where(eq(submissions.id, id));
      await logAction(tx, mod.id, "submission.approve", { type: "submission", id }, undefined, { starId: sub.starId, playerId, recordId: record!.id });
      return record!.id;
    });
    return c.json({ ok: true, recordId });
  })

  .post("/:id/reject", requireRole("mod"), async (c) => {
    const mod = c.var.user!;
    const id = intParam(c, "id");
    const body = await c.req.json().catch(() => ({}));
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) || null : null;
    const db = c.var.db;
    const updated = await db
      .update(submissions)
      .set({ status: "rejected", reason, decidedBy: mod.id, decidedAt: nowIso() })
      .where(and(eq(submissions.id, id), eq(submissions.status, "pending")))
      .returning({ starId: submissions.starId });
    if (!updated.length) fail(404, "No pending submission with that id");
    await logAction(db, mod.id, "submission.reject", { type: "submission", id }, undefined, { starId: updated[0]!.starId, reason });
    return c.json({ ok: true });
  });

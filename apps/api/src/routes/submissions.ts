import { hasRole, type NewStarProposal, type Submission, type SubmissionForReview, type SubmissionStatus, type TierVote, type TierVoteInput } from "@kaizo/shared";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { listUnchanged } from "../cache";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { requireRole, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { claimRequests, playerAliases, players, records, stars, submissions, userIdentities, users } from "../db/schema";
import { fail, intParam, jsonBody, nowIso } from "../http";
import { date, text, tier, url } from "./mod/common";
import { createPlayer } from "./mod/players";
import { createStar, parseHacks } from "./mod/stars";
import { applyConsensus, parseVote, recountForPlayers, saveVote } from "../votes";

/** Stage, name, tier and hacks of a star, from a request body. */
function parseStar(v: unknown) {
  if (!v || typeof v !== "object" || Array.isArray(v)) fail(400, "Expected the new star's details");
  const body = v as Record<string, unknown>;
  return {
    stage: text(body, "stage", { max: 100, required: true })!,
    name: text(body, "name", { max: 150, required: true })!,
    tier: tier(body),
    hacks: parseHacks(body.hacks) ?? fail(400, "A star needs at least one hack"),
  };
}

const sameStar = (a: { stage: string; name: string }, b: { stage: string; name: string }) =>
  a.stage.toLowerCase() === b.stage.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();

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

type Row = { sub: typeof submissions.$inferSelect; star: typeof stars.$inferSelect | null };
type StarRef = NonNullable<TierVote["lower"]>;

/** The bracket stars of the given submissions' votes, by id. */
async function voteStars(db: Db, rows: Row[]): Promise<Map<number, StarRef>> {
  const ids = [...new Set(rows.flatMap((r) => [r.sub.vote?.lowerStarId, r.sub.vote?.upperStarId]).filter((x): x is number => typeof x === "number"))];
  if (!ids.length) return new Map();
  const found = await db.select({ id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, tier: stars.tier }).from(stars).where(inArray(stars.id, ids));
  return new Map(found.map((s) => [s.id, s]));
}

function toVote(v: TierVoteInput | null, starMap: Map<number, StarRef>, at: string): TierVote | null {
  if (!v) return null;
  const ref = (id: number | null) => (id === null ? null : (starMap.get(id) ?? null));
  return { lower: ref(v.lowerStarId), upper: ref(v.upperStarId), pickedTier: v.pickedTier, updatedAt: at };
}

function toSubmission({ sub, star }: Row, starMap: Map<number, StarRef>): Submission {
  return {
    id: sub.id,
    status: sub.status,
    star: star && { id: star.id, slug: star.slug, stage: star.stage, name: star.name, tier: star.tier },
    vote: toVote(sub.vote ?? null, starMap, sub.createdAt),
    newStar: sub.newStar ?? null,
    newPlayerName: sub.newPlayerName,
    videoUrl: sub.videoUrl,
    noVideoReason: sub.noVideoReason,
    achievedAt: sub.achievedAt,
    note: sub.note,
    reason: sub.reason,
    createdAt: sub.createdAt,
    decidedAt: sub.decidedAt,
  };
}

export const submissionsRoute = new Hono<AppEnv>()
  /** Submit a clear of a listed star, or (with `newStar`) a star to add to the list. */
  .post("/", async (c) => {
    listUnchanged(c); // waits for a mod; nothing on the list changes
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    // A clear may come without a video if the submitter explains why; a new star always needs one.
    const videoUrl = url(body, "videoUrl");
    const noVideoReason = videoUrl ? null : text(body, "noVideoReason", { max: 1000 });
    if (!videoUrl && (body.newStar || !noVideoReason)) fail(400, body.newStar ? "A video link is required" : "Add a video link, or explain why there's no video");
    const note = text(body, "note", { max: 500 });
    const db = c.var.db;
    const [account] = await db
      .select({ playerId: users.playerId, bannedAt: players.bannedAt })
      .from(users)
      .leftJoin(players, eq(users.playerId, players.id))
      .where(eq(users.id, user.id));
    if (account?.bannedAt) fail(403, "You're banned from the list, so you can't submit.");
    const playerId = account?.playerId ?? null;

    let starId: number | null = null;
    let newStar: NewStarProposal | null = null;
    if (body.newStar) {
      const ownClear = (body.newStar as Record<string, unknown>).ownClear !== false;
      // A new star has to be placed: its tier is the one picked in the vote.
      if (!body.vote) fail(400, "Place the new star: compare it with your clears and pick a tier");
      const parsed = parseStar({ ...(body.newStar as object), tier: (body.vote as Record<string, unknown>).pickedTier });
      newStar = { ...parsed, ownClear };
      const listed = await db
        .select({ stage: stars.stage, name: stars.name })
        .from(stars)
        .where(and(isNull(stars.archivedAt), sql`lower(${stars.name}) = ${newStar.name.toLowerCase()}`));
      if (listed.some((s) => sameStar(s, newStar!))) fail(409, "That star is already on the list. Submit a clear of it instead.");
    } else {
      starId = Number(body.starId);
      if (!Number.isInteger(starId)) fail(400, "Pick a star");
      const [star] = await db.select({ id: stars.id, archivedAt: stars.archivedAt }).from(stars).where(eq(stars.id, starId));
      if (!star || star.archivedAt) fail(404, "Star not found");
    }
    // A new star whose video isn't the submitter's own clear adds no clear, so it needs no player.
    const addsClear = !newStar || newStar.ownClear;
    const achievedAt = addsClear ? date(body, "achievedAt") : null;

    let newPlayerName: string | null = null;
    if (playerId) {
      if (starId !== null) {
        const [dup] = await db.select({ id: records.id }).from(records).where(and(eq(records.starId, starId), eq(records.playerId, playerId)));
        if (dup) fail(409, "You already have a clear on this star");
      }
    } else {
      const [claim] = await db
        .select({ id: claimRequests.id })
        .from(claimRequests)
        .where(and(eq(claimRequests.userId, user.id), eq(claimRequests.status, "pending")));
      if (claim) fail(409, "Your player claim is still waiting for a mod. You can submit once it's approved.");
      if (addsClear) {
        newPlayerName = text(body, "newPlayerName", { max: 60, required: true });
        const existing = await findPlayerByName(db, newPlayerName!);
        if (existing)
          fail(409, `“${existing.displayName}” is already on the list. If that's you, claim that player from your account page first.`);
      }
    }

    // The tier vote: null is "no opinion" (not allowed for a new star, checked above).
    const vote: TierVoteInput | null = body.vote ? await parseVote(db, body.vote, { starId, playerId }) : null;

    const [{ n: pendingCount }] = (await db
      .select({ n: count() })
      .from(submissions)
      .where(and(eq(submissions.userId, user.id), eq(submissions.status, "pending")))) as [{ n: number }];
    if (pendingCount >= MAX_PENDING) fail(429, `You have ${MAX_PENDING} submissions waiting already. Wait for a mod to review them.`);
    if (starId !== null) {
      const [same] = await db
        .select({ id: submissions.id })
        .from(submissions)
        .where(and(eq(submissions.userId, user.id), eq(submissions.starId, starId), eq(submissions.status, "pending")));
      if (same) fail(409, "You already submitted a clear for this star. It's waiting for a mod.");
    } else {
      const waiting = await db
        .select({ newStar: submissions.newStar })
        .from(submissions)
        .where(and(eq(submissions.userId, user.id), isNull(submissions.starId), eq(submissions.status, "pending")));
      if (waiting.some((w) => w.newStar && sameStar(w.newStar, newStar!))) fail(409, "You already submitted this star. It's waiting for a mod.");
    }

    const [sub] = await db
      .insert(submissions)
      .values({ userId: user.id, starId, newStar, newPlayerName, videoUrl, noVideoReason, achievedAt, note, vote })
      .returning({ id: submissions.id });
    await logAction(db, user.id, "submission.create", { type: "submission", id: sub!.id }, undefined, {
      starId,
      newStar,
      playerId,
      newPlayerName,
      videoUrl,
      noVideoReason,
      vote,
    });
    return c.json({ id: sub!.id }, 201);
  })

  /** Your own submissions, newest first. */
  .get("/mine", async (c) => {
    const user = requireUser(c.var.user);
    const rows = await c.var.db
      .select({ sub: submissions, star: stars })
      .from(submissions)
      .leftJoin(stars, eq(submissions.starId, stars.id))
      .where(eq(submissions.userId, user.id))
      .orderBy(desc(submissions.id))
      .limit(200);
    const starMap = await voteStars(c.var.db, rows);
    return c.json(rows.map((r) => toSubmission(r, starMap)));
  })

  /** Withdraw your own pending submission. */
  .delete("/:id", async (c) => {
    listUnchanged(c); // waits for a mod; nothing on the list changes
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
      .leftJoin(stars, eq(submissions.starId, stars.id))
      .innerJoin(users, eq(submissions.userId, users.id))
      .leftJoin(players, eq(users.playerId, players.id))
      .leftJoin(decider, eq(submissions.decidedBy, decider.id))
      .where(eq(submissions.status, status))
      .orderBy(status === "pending" ? submissions.id : desc(submissions.decidedAt))
      .limit(100);
    const userIds = [...new Set(rows.map((r) => r.user.id))];
    const identities = userIds.length ? await db.select().from(userIdentities).where(inArray(userIdentities.userId, userIds)) : [];
    const starMap = await voteStars(db, rows);

    const body: SubmissionForReview[] = rows.map((r) => ({
      ...toSubmission(r, starMap),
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
   * links their account to it. A new-star submission first creates the star, from `star` (the
   * mod's final stage, name, tier and hacks) or else as proposed, with the video as its showcase;
   * the clear is only added when the video is the submitter's own.
   */
  .post("/:id/approve", requireRole("mod"), async (c) => {
    const mod = c.var.user!;
    const id = intParam(c, "id");
    const body = await c.req.json().catch(() => ({}));
    const db = c.var.db;
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, id));
    if (!sub || sub.status !== "pending") fail(404, "No pending submission with that id");
    if (sub.userId === mod.id && !hasRole(mod.role, "admin")) fail(403, "Another mod has to approve your own submission");
    const [submitter] = await db
      .select({ bannedAt: players.bannedAt })
      .from(users)
      .innerJoin(players, eq(users.playerId, players.id))
      .where(eq(users.id, sub.userId));
    if (submitter?.bannedAt) fail(409, "The submitter is banned. Reject this submission instead.");

    const recordId = await db.transaction(async (tx) => {
      // Take the submission first, inside the transaction: if another mod approved or rejected it
      // meanwhile, this matches nothing and stops before anything is created twice.
      const taken = await tx
        .update(submissions)
        .set({ status: "approved", decidedBy: mod.id, decidedAt: nowIso() })
        .where(and(eq(submissions.id, id), eq(submissions.status, "pending")))
        .returning({ id: submissions.id });
      if (!taken.length) fail(409, "Another mod has just decided this submission");
      let starId = sub.starId;
      if (starId === null) {
        const proposal = sub.newStar ?? fail(500, "Submission has no star");
        const fields = parseStar(body?.star ?? proposal);
        const star = await createStar(tx, mod.id, { ...fields, description: null, videoUrl: sub.videoUrl });
        starId = star.id;
        if (!proposal.ownClear) {
          // The submitter's vote is kept, but only counts once they have a clear of the star.
          if (sub.vote) await saveVote(tx, sub.userId, starId, sub.vote);
          await applyConsensus(tx, [starId], mod.id);
          await tx.update(submissions).set({ starId }).where(eq(submissions.id, id));
          await logAction(tx, mod.id, "submission.approve", { type: "submission", id }, undefined, { starId, recordId: null });
          return null;
        }
      }

      const [account] = await tx.select({ playerId: users.playerId }).from(users).where(eq(users.id, sub.userId));
      let playerId = account?.playerId ?? null;
      if (!playerId) {
        const chosen = Number(body?.playerId);
        if (Number.isInteger(chosen) && chosen > 0) {
          const [p] = await tx.select({ id: players.id, bannedAt: players.bannedAt }).from(players).where(eq(players.id, chosen));
          if (!p) fail(404, "Player not found");
          if (p.bannedAt) fail(409, "That player is banned. Reject this submission instead.");
          const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.playerId, chosen));
          if (owner) fail(409, "That player is already linked to another account");
          playerId = chosen;
        } else {
          playerId = (await createPlayer(tx, mod.id, sub.newPlayerName ?? fail(400, "Pick a player for this submission"), null)).id;
        }
        await tx.update(users).set({ playerId }).where(eq(users.id, sub.userId));
        await logAction(tx, mod.id, "user.link_player", { type: "user", id: sub.userId }, { playerId: null }, { playerId, reason: `submission ${id}` });
      }

      const [dup] = await tx.select({ id: records.id }).from(records).where(and(eq(records.starId, starId), eq(records.playerId, playerId)));
      if (dup) fail(409, "That player already has a clear on this star. Reject this submission instead.");
      const [{ maxOrder }] = (await tx
        .select({ maxOrder: sql<number>`coalesce(max(${records.completionOrder}), 0)` })
        .from(records)
        .where(eq(records.starId, starId))) as [{ maxOrder: number }];
      const [record] = await tx
        .insert(records)
        .values({
          starId,
          playerId,
          videoUrl: sub.videoUrl,
          achievedAt: sub.achievedAt,
          completionOrder: maxOrder + 1,
          status: "approved",
          verifiedBy: mod.id,
        })
        .returning();
      await logAction(tx, mod.id, "record.create", { type: "record", id: record!.id }, undefined, record);
      await tx
        .update(submissions)
        .set({ starId, recordId: record!.id })
        .where(eq(submissions.id, id));
      await logAction(tx, mod.id, "submission.approve", { type: "submission", id }, undefined, { starId, playerId, recordId: record!.id });
      // The vote counts now that the clear is on the list. The new clear can also change the
      // player's skill level, so every star they voted on is recounted.
      if (sub.vote) await saveVote(tx, sub.userId, starId, sub.vote);
      await recountForPlayers(tx, [playerId], mod.id, [starId]);
      return record!.id;
    });
    return c.json({ ok: true, recordId });
  })

  .post("/:id/reject", requireRole("mod"), async (c) => {
    listUnchanged(c); // a rejected submission never reached the list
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

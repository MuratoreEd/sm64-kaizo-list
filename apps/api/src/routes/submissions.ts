import { canUse, hasRole, inEvent, utcDay, type HackClear, type HackSummary, type NewStarProposal, type Submission, type SubmissionEvent, type SubmissionForReview, type SubmissionStatus, type TierVote, type TierVoteInput } from "@kaizo/shared";
import { and, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { gamesChanged, listUnchanged } from "../cache";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { requireRole, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { claimRequests, hacks, playerAliases, players, records, starEvents, stars, submissions, userIdentities, users } from "../db/schema";
import { addHackClears, forgetSpotChecks, hackPlan, parseHackClear } from "../hackClear";
import { openEvents } from "../games/events";
import { settleBounties } from "../games/bounties";
import { settleClears, settleVote } from "../games/settle";
import { fail, intParam, jsonBody, nowIso } from "../http";
import { date, text, tier, url, type Tx } from "./mod/common";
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

/** The stars a submission is a clear of. */
const starsOf = (sub: Pick<typeof submissions.$inferSelect, "starId" | "hackClear">) =>
  sub.hackClear ? sub.hackClear.stars.map((s) => s.starId) : sub.starId === null ? [] : [sub.starId];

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

/** The submitting account's player (null if not on the list yet), refusing banned players. */
async function submitterPlayer(db: Db, userId: number) {
  const [account] = await db
    .select({ playerId: users.playerId, bannedAt: players.bannedAt })
    .from(users)
    .leftJoin(players, eq(users.playerId, players.id))
    .where(eq(users.id, userId));
  if (account?.bannedAt) fail(403, "You're banned from the list, so you can't submit.");
  return account?.playerId ?? null;
}

/**
 * For an account with no player: refuses while a claim waits, and (when the submission adds a
 * clear) returns the name the player is created with on approval.
 */
async function newPlayerName(db: Db, userId: number, body: Record<string, unknown>, addsClear: boolean) {
  const [claim] = await db
    .select({ id: claimRequests.id })
    .from(claimRequests)
    .where(and(eq(claimRequests.userId, userId), eq(claimRequests.status, "pending")));
  if (claim) fail(409, "Your player claim is still waiting for a mod. You can submit once it's approved.");
  if (!addsClear) return null;
  const name = text(body, "newPlayerName", { max: 60, required: true })!;
  const existing = await findPlayerByName(db, name);
  if (existing) fail(409, `“${existing.displayName}” is already on the list. If that's you, claim that player from your account page first.`);
  return name;
}

async function checkPendingLimit(db: Db, userId: number) {
  const [{ n }] = (await db
    .select({ n: count() })
    .from(submissions)
    .where(and(eq(submissions.userId, userId), eq(submissions.status, "pending")))) as [{ n: number }];
  if (n >= MAX_PENDING) fail(429, `You have ${MAX_PENDING} submissions waiting already. Wait for a mod to review them.`);
}

/**
 * The player an approved clear goes to: the submitter's linked player, or else the existing player
 * the mod picked (`body.playerId`) or a new one named as submitted, which the account is then linked to.
 */
async function playerForApproval(tx: Tx, modId: number, sub: typeof submissions.$inferSelect, body: { playerId?: unknown } | null) {
  const [account] = await tx.select({ playerId: users.playerId }).from(users).where(eq(users.id, sub.userId));
  if (account?.playerId) return account.playerId;
  let playerId: number;
  const chosen = Number(body?.playerId);
  if (Number.isInteger(chosen) && chosen > 0) {
    const [p] = await tx.select({ id: players.id, bannedAt: players.bannedAt }).from(players).where(eq(players.id, chosen));
    if (!p) fail(404, "Player not found");
    if (p.bannedAt) fail(409, "That player is banned. Reject this submission instead.");
    const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.playerId, chosen));
    if (owner) fail(409, "That player is already linked to another account");
    playerId = chosen;
  } else {
    playerId = (await createPlayer(tx, modId, sub.newPlayerName ?? fail(400, "Pick a player for this submission"), null)).id;
  }
  await tx.update(users).set({ playerId }).where(eq(users.id, sub.userId));
  await logAction(tx, modId, "user.link_player", { type: "user", id: sub.userId }, { playerId: null }, { playerId, reason: `submission ${sub.id}` });
  return playerId;
}

type Row = { sub: typeof submissions.$inferSelect; star: typeof stars.$inferSelect | null; event: typeof starEvents.$inferSelect | null };
type StarRef = NonNullable<TierVote["lower"]>;

type Refs = { stars: Map<number, StarRef>; hacks: Map<number, HackSummary>; repeats: Set<number> };

/**
 * The stars and hacks the given submissions point at besides their own star (vote brackets, full-hack
 * stars), and which pending ones are for an event star the submitter has already cleared.
 */
async function loadRefs(db: Db, rows: Row[]): Promise<Refs> {
  const ids = [
    ...new Set(
      rows
        .flatMap((r) => [r.sub.vote?.lowerStarId, r.sub.vote?.upperStarId, ...(r.sub.hackClear?.stars.map((s) => s.starId) ?? [])])
        .filter((x): x is number => typeof x === "number"),
    ),
  ];
  const hackIds = [...new Set(rows.map((r) => r.sub.hackClear?.hackId).filter((x): x is number => typeof x === "number"))];
  const found = ids.length
    ? await db.select({ id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, tier: stars.tier }).from(stars).where(inArray(stars.id, ids))
    : [];
  const hackRows = hackIds.length
    ? await db.select({ id: hacks.id, abbreviation: hacks.abbreviation, name: hacks.name }).from(hacks).where(inArray(hacks.id, hackIds))
    : [];
  const forEvent = rows.filter((r) => r.sub.status === "pending" && r.sub.eventId && r.sub.starId).map((r) => r.sub.id);
  const repeats = forEvent.length
    ? await db
        .select({ id: submissions.id })
        .from(submissions)
        .innerJoin(users, eq(submissions.userId, users.id))
        .innerJoin(records, and(eq(records.starId, submissions.starId), eq(records.playerId, users.playerId)))
        .where(inArray(submissions.id, forEvent))
    : [];
  return { stars: new Map(found.map((s) => [s.id, s])), hacks: new Map(hackRows.map((h) => [h.id, h])), repeats: new Set(repeats.map((r) => r.id)) };
}

function toHackClear(sub: typeof submissions.$inferSelect, refs: Refs): HackClear | null {
  const data = sub.hackClear;
  if (!data) return null;
  return {
    hack: refs.hacks.get(data.hackId) ?? { id: data.hackId, abbreviation: "?", name: "Deleted hack" },
    videoUrls: data.videoUrls,
    stars: data.stars.flatMap((s) => {
      const star = refs.stars.get(s.starId);
      // A star deleted since is left out.
      return star ? [{ star, videoUrl: s.videoUrl, spotCheck: s.spotCheck, approved: s.approved ?? null }] : [];
    }),
  };
}

function toVote(v: TierVoteInput | null, starMap: Map<number, StarRef>, at: string): TierVote | null {
  if (!v) return null;
  const ref = (id: number | null) => (id === null ? null : (starMap.get(id) ?? null));
  return { lower: ref(v.lowerStarId), upper: ref(v.upperStarId), pickedTier: v.pickedTier, updatedAt: at };
}

function toEvent({ sub, event }: Row, refs: Refs): SubmissionEvent | null {
  if (!event) return null;
  return { kind: event.kind, slot: event.slot, startsAt: event.startsAt, repeat: refs.repeats.has(sub.id) };
}

function toSubmission(row: Row, refs: Refs): Submission {
  const { sub, star } = row;
  return {
    id: sub.id,
    status: sub.status,
    star: star && { id: star.id, slug: star.slug, stage: star.stage, name: star.name, tier: star.tier },
    vote: toVote(sub.vote ?? null, refs.stars, sub.createdAt),
    newStar: sub.newStar ?? null,
    hackClear: toHackClear(sub, refs),
    newPlayerName: sub.newPlayerName,
    videoUrl: sub.videoUrl,
    noVideoReason: sub.noVideoReason,
    achievedAt: sub.achievedAt,
    note: sub.note,
    reason: sub.reason,
    event: toEvent(row, refs),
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
    const playerId = await submitterPlayer(db, user.id);

    let starId: number | null = null;
    let listed = true; // false for a First Steps star that isn't on the list
    let newStar: NewStarProposal | null = null;
    if (body.newStar) {
      const ownClear = (body.newStar as Record<string, unknown>).ownClear !== false;
      // A new star has to be placed: its tier is the one picked in the vote.
      if (!body.vote) fail(400, "Place the new star: compare it with your clears and pick a tier");
      const parsed = parseStar({ ...(body.newStar as object), tier: (body.vote as Record<string, unknown>).pickedTier });
      newStar = { ...parsed, ownClear };
      const sameName = await db
        .select({ stage: stars.stage, name: stars.name })
        .from(stars)
        .where(and(isNull(stars.archivedAt), sql`lower(${stars.name}) = ${newStar.name.toLowerCase()}`));
      if (sameName.some((s) => sameStar(s, newStar!))) fail(409, "That star is already on the list. Submit a clear of it instead.");
    } else {
      starId = Number(body.starId);
      if (!Number.isInteger(starId)) fail(400, "Pick a star");
      const [star] = await db.select({ id: stars.id, archivedAt: stars.archivedAt, starterOrder: stars.starterOrder }).from(stars).where(eq(stars.id, starId));
      listed = !star?.archivedAt;
      if (!star || (!listed && (star.starterOrder === null || !canUse(user.role, "games")))) fail(404, "Star not found");
    }
    // A new star whose video isn't the submitter's own clear adds no clear, so it needs no player.
    const addsClear = !newStar || newStar.ownClear;
    const achievedAt = addsClear ? date(body, "achievedAt") : null;

    // The daily or a weekly star, while it takes submissions. Without a date that fits it, a clear is just a clear.
    const event = starId === null || !canUse(user.role, "games") ? undefined : (await openEvents(db)).find((e) => e.starId === starId);
    const eventId = event && inEvent(event, achievedAt, utcDay(Date.now())) ? event.id : null;

    let newPlayer: string | null = null;
    let repeat = false;
    if (playerId) {
      if (starId !== null) {
        const [dup] = await db.select({ videoUrl: records.videoUrl }).from(records).where(and(eq(records.starId, starId), eq(records.playerId, playerId)));
        if (dup) {
          if (!event) fail(409, "You already have a clear on this star");
          const star = event.kind === "daily" ? "daily star" : "weekly star";
          const [entered] = await db
            .select({ id: submissions.id })
            .from(submissions)
            .where(and(eq(submissions.userId, user.id), eq(submissions.eventId, event.id), eq(submissions.status, "approved")));
          if (entered) fail(409, `You already have this ${star}`);
          if (!eventId) fail(400, `You've cleared this one before, so add the date you beat it again. It has to be while it was the ${star}.`);
          if (!videoUrl || videoUrl === dup.videoUrl) fail(400, `You've cleared this one before, so the ${star} needs a new video`);
          repeat = true;
        }
      }
    } else {
      newPlayer = await newPlayerName(db, user.id, body, addsClear);
    }

    // The tier vote: null is "no opinion" (not allowed for a new star, checked above). A star that isn't on the list has no tier to vote on.
    const vote: TierVoteInput | null = body.vote && !repeat && listed ? await parseVote(db, body.vote, { starId, playerId }) : null;

    await checkPendingLimit(db, user.id);
    if (starId !== null) {
      const [same] = await db
        .select({ id: submissions.id })
        .from(submissions)
        .where(and(eq(submissions.userId, user.id), eq(submissions.starId, starId), eq(submissions.status, "pending")));
      if (same) fail(409, "You already submitted a clear for this star. It's waiting for a mod.");
      const inRun = await db
        .select({ hackClear: submissions.hackClear })
        .from(submissions)
        .where(and(eq(submissions.userId, user.id), eq(submissions.status, "pending"), isNotNull(submissions.hackClear)));
      if (inRun.some((r) => r.hackClear!.stars.some((s) => s.starId === starId)))
        fail(409, "This star is in your full-hack submission that's waiting for a mod.");
    } else {
      const waiting = await db
        .select({ newStar: submissions.newStar })
        .from(submissions)
        .where(and(eq(submissions.userId, user.id), isNull(submissions.starId), eq(submissions.status, "pending")));
      if (waiting.some((w) => w.newStar && sameStar(w.newStar, newStar!))) fail(409, "You already submitted this star. It's waiting for a mod.");
    }

    const [sub] = await db
      .insert(submissions)
      .values({ userId: user.id, starId, newStar, newPlayerName: newPlayer, videoUrl, noVideoReason, achievedAt, note, vote, eventId })
      .returning({ id: submissions.id });
    await logAction(db, user.id, "submission.create", { type: "submission", id: sub!.id }, undefined, {
      starId,
      newStar,
      playerId,
      newPlayerName: newPlayer,
      videoUrl,
      noVideoReason,
      vote,
      eventId,
    });
    return c.json({ id: sub!.id }, 201);
  })

  /** What the Full hack form shows for a hack: its stars, which ones you'd submit, and the ones to link (new spot checks each time). */
  .get("/hack/:hackId", async (c) => {
    listUnchanged(c); // stores the new spot checks; nothing on the list changes
    const user = requireUser(c.var.user);
    const db = c.var.db;
    const playerId = await submitterPlayer(db, user.id);
    return c.json(await hackPlan(db, user.id, playerId, intParam(c, "hackId"), "draw"));
  })

  /** Submit a full-hack clear: every listed star of the hack you haven't cleared or submitted yet. */
  .post("/hack", async (c) => {
    listUnchanged(c); // waits for a mod; nothing on the list changes
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    const db = c.var.db;
    const playerId = await submitterPlayer(db, user.id);
    const newPlayer = playerId ? null : await newPlayerName(db, user.id, body, true);
    const hackId = Number(body.hackId);
    if (!Number.isInteger(hackId)) fail(400, "Pick a hack");
    const hackClear = parseHackClear(body, await hackPlan(db, user.id, playerId, hackId, "check"));
    const achievedAt = date(body, "achievedAt");
    const note = text(body, "note", { max: 500 });
    await checkPendingLimit(db, user.id);
    // A run that includes the daily or a weekly star counts for it too.
    const events = canUse(user.role, "games") ? await openEvents(db) : [];
    const event = events.find((e) => hackClear.stars.some((s) => s.starId === e.starId) && inEvent(e, achievedAt, utcDay(Date.now())));

    const [sub] = await db
      .insert(submissions)
      .values({ eventId: event?.id, userId: user.id, hackClear, newPlayerName: newPlayer, videoUrl: hackClear.videoUrls[0]!, achievedAt, note })
      .returning({ id: submissions.id });
    // Used up: submitting again needs a fresh page load.
    await forgetSpotChecks(db, user.id, hackId);
    await logAction(db, user.id, "submission.create", { type: "submission", id: sub!.id }, undefined, { hackClear, playerId, newPlayerName: newPlayer });
    return c.json({ id: sub!.id }, 201);
  })

  /** Your own submissions, newest first. */
  .get("/mine", async (c) => {
    const user = requireUser(c.var.user);
    const rows = await c.var.db
      .select({ sub: submissions, star: stars, event: starEvents })
      .from(submissions)
      .leftJoin(stars, eq(submissions.starId, stars.id))
      .leftJoin(starEvents, eq(submissions.eventId, starEvents.id))
      .where(eq(submissions.userId, user.id))
      .orderBy(desc(submissions.id))
      .limit(200);
    const refs = await loadRefs(c.var.db, rows);
    return c.json(rows.map((r) => toSubmission(r, refs)));
  })

  /** Withdraw your own pending submission. */
  .delete("/:id", async (c) => {
    listUnchanged(c); // waits for a mod; nothing on the list changes
    const user = requireUser(c.var.user);
    const id = intParam(c, "id");
    await c.var.db.transaction(async (tx) => {
      const [gone] = await tx
        .delete(submissions)
        .where(and(eq(submissions.id, id), eq(submissions.userId, user.id), eq(submissions.status, "pending")))
        .returning();
      if (!gone) fail(404, "No pending submission with that id");
      // A bounty may have been waiting for it.
      if (await settleBounties(tx, starsOf(gone))) gamesChanged(c);
    });
    return c.body(null, 204);
  })

  // ---------- mods ----------

  .get("/", requireRole("mod"), async (c) => {
    const status = (c.req.query("status") ?? "pending") as SubmissionStatus;
    if (!["pending", "approved", "rejected"].includes(status)) fail(400, "Invalid status");
    const db = c.var.db;
    const rows = await db
      .select({ sub: submissions, star: stars, event: starEvents, user: users, player: players, decider: { id: decider.id, displayName: decider.displayName } })
      .from(submissions)
      .leftJoin(stars, eq(submissions.starId, stars.id))
      .leftJoin(starEvents, eq(submissions.eventId, starEvents.id))
      .innerJoin(users, eq(submissions.userId, users.id))
      .leftJoin(players, eq(users.playerId, players.id))
      .leftJoin(decider, eq(submissions.decidedBy, decider.id))
      .where(eq(submissions.status, status))
      .orderBy(status === "pending" ? submissions.id : desc(submissions.decidedAt))
      .limit(100);
    const userIds = [...new Set(rows.map((r) => r.user.id))];
    const identities = userIds.length ? await db.select().from(userIdentities).where(inArray(userIdentities.userId, userIds)) : [];
    const refs = await loadRefs(db, rows);

    const body: SubmissionForReview[] = rows.map((r) => ({
      ...toSubmission(r, refs),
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
   * the clear is only added when the video is the submitter's own. A daily or weekly star they had
   * already cleared adds no second clear: it only pays the reward.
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
      if (sub.hackClear) {
        // A full-hack clear: a clear for every star the mod left ticked (`starIds`; all when not given).
        const only = Array.isArray(body?.starIds) ? (body.starIds as unknown[]).map(Number) : null;
        const playerId = await playerForApproval(tx, mod.id, sub, body);
        const added = await addHackClears(tx, mod.id, id, sub.hackClear, playerId, sub.achievedAt, only);
        await logAction(tx, mod.id, "submission.approve", { type: "submission", id }, undefined, { hackId: sub.hackClear.hackId, playerId, starIds: added.map((r) => r.starId) });
        await recountForPlayers(tx, [playerId], mod.id, added.map((r) => r.starId));
        await settleClears(tx, playerId, added.map((r) => ({ recordId: r.id, starId: r.starId, achievedAt: r.achievedAt })), sub);
        return null;
      }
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

      const playerId = await playerForApproval(tx, mod.id, sub, body);

      const [dup] = await tx.select({ id: records.id }).from(records).where(and(eq(records.starId, starId), eq(records.playerId, playerId)));
      if (dup && sub.eventId) {
        await logAction(tx, mod.id, "submission.approve", { type: "submission", id }, undefined, { starId, playerId, recordId: null, eventId: sub.eventId });
        await settleClears(tx, playerId, [{ recordId: null, starId, achievedAt: sub.achievedAt }], sub);
        gamesChanged(c); // no new clear, so the list stays as it is
        return null;
      }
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
      await settleClears(tx, playerId, [{ recordId: record!.id, starId, achievedAt: sub.achievedAt }], sub);
      if (sub.vote) await settleVote(tx, sub.userId, starId, record!.id);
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
    await db.transaction(async (tx) => {
      const [sub] = await tx
        .update(submissions)
        .set({ status: "rejected", reason, decidedBy: mod.id, decidedAt: nowIso() })
        .where(and(eq(submissions.id, id), eq(submissions.status, "pending")))
        .returning();
      if (!sub) fail(404, "No pending submission with that id");
      await logAction(tx, mod.id, "submission.reject", { type: "submission", id }, undefined, { starId: sub.starId, reason });
      // A bounty may have been waiting for it.
      if (await settleBounties(tx, starsOf(sub))) gamesChanged(c);
    });
    return c.json({ ok: true });
  });

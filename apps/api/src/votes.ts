// Tier votes (docs/TIER_SYSTEM.md): weighing them, the consensus tier, and moving stars to it.
import {
  MIN_TIER,
  VOTES,
  bracketRange,
  consensusTier,
  skillLevel,
  voteWeight,
  weightNeeded,
  type StarVotesForReview,
  type TierVote,
  type TierVoteInput,
  type VoteSummary,
} from "@kaizo/shared";
import { and, count, eq, inArray, isNull, max, or, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "./app";
import { logAction } from "./audit";
import { cached } from "./cache";
import { players, records, stars, tierVotes, users } from "./db/schema";
import { fail } from "./http";
import type { Tx } from "./routes/mod/common";

type VoteStarRow = { id: number; slug: string; stage: string; name: string; tier: number; tierLocked: boolean; isAnchor: boolean; archivedAt: string | null };

/** Tier of the hardest star on the list. */
export async function topTier(db: Tx): Promise<number> {
  const [row] = await db.select({ top: max(stars.tier) }).from(stars).where(isNull(stars.archivedAt));
  return row?.top ?? MIN_TIER;
}

async function loadStars(db: Tx, ids: number[]): Promise<Map<number, VoteStarRow>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({
      id: stars.id,
      slug: stars.slug,
      stage: stars.stage,
      name: stars.name,
      tier: stars.tier,
      tierLocked: stars.tierLocked,
      isAnchor: stars.isAnchor,
      archivedAt: stars.archivedAt,
    })
    .from(stars)
    .where(inArray(stars.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r]));
}

/** For each player: the stars they've cleared (approved, on the list) and their skill level. */
async function loadSkills(db: Tx, playerIds: number[]) {
  const out = new Map<number, { cleared: Set<number>; skill: number }>();
  if (!playerIds.length) return out;
  const rows = await db
    .select({ playerId: records.playerId, starId: records.starId, tier: stars.tier })
    .from(records)
    .innerJoin(stars, eq(records.starId, stars.id))
    .where(and(inArray(records.playerId, [...new Set(playerIds)]), eq(records.status, "approved"), isNull(stars.archivedAt)));
  const tiers = new Map<number, number[]>();
  for (const r of rows) {
    if (!out.has(r.playerId)) out.set(r.playerId, { cleared: new Set(), skill: 0 });
    out.get(r.playerId)!.cleared.add(r.starId);
    tiers.set(r.playerId, [...(tiers.get(r.playerId) ?? []), r.tier]);
  }
  for (const [id, t] of tiers) out.get(id)!.skill = skillLevel(t);
  return out;
}

/** Approved clears of each star by players who aren't banned. */
async function loadClearCounts(db: Tx, starIds: number[]): Promise<Map<number, number>> {
  if (!starIds.length) return new Map();
  const rows = await db
    .select({ starId: records.starId, n: count() })
    .from(records)
    .innerJoin(players, eq(records.playerId, players.id))
    .where(and(inArray(records.starId, [...new Set(starIds)]), eq(records.status, "approved"), isNull(players.bannedAt)))
    .groupBy(records.starId);
  return new Map(rows.map((r) => [r.starId, r.n]));
}

export interface Evaluated {
  star: VoteStarRow;
  consensus: number | null;
  /** Votes that count: the voter has an approved clear of the star and isn't banned. */
  counted: number;
  /** Total weight of the counted votes, and what the star needs before they move it (weightNeeded). */
  weight: number;
  needed: number;
  flagged: boolean;
  votes: StarVotesForReview["votes"];
}

/**
 * Weighs the votes on the given stars (all stars with votes when `starIds` is null) against today's
 * tiers: span from the bracket stars' current tiers, distance from the voter's current skill level.
 */
export async function evaluateStars(db: Tx, starIds: number[] | null): Promise<Map<number, Evaluated>> {
  const out = new Map<number, Evaluated>();
  if (starIds && !starIds.length) return out;
  const rows = await db
    .select({
      vote: tierVotes,
      userName: users.displayName,
      playerId: users.playerId,
      playerSlug: players.slug,
      playerName: players.displayName,
      bannedAt: players.bannedAt,
    })
    .from(tierVotes)
    .innerJoin(users, eq(tierVotes.userId, users.id))
    .leftJoin(players, eq(users.playerId, players.id))
    .where(starIds ? inArray(tierVotes.starId, [...new Set(starIds)]) : undefined);
  if (!rows.length) return out;

  const [starMap, skills, top, clearCounts] = await Promise.all([
    loadStars(db, rows.flatMap((r) => [r.vote.starId, r.vote.lowerStarId, r.vote.upperStarId].filter((x): x is number => x !== null))),
    loadSkills(db, rows.flatMap((r) => (r.playerId ? [r.playerId] : []))),
    topTier(db),
    loadClearCounts(db, rows.map((r) => r.vote.starId)),
  ]);

  for (const r of rows) {
    const star = starMap.get(r.vote.starId);
    if (!star) continue;
    let e = out.get(star.id);
    if (!e) out.set(star.id, (e = { star, consensus: null, counted: 0, weight: 0, needed: weightNeeded(clearCounts.get(star.id) ?? 0), flagged: false, votes: [] }));
    const lower = r.vote.lowerStarId === null ? null : (starMap.get(r.vote.lowerStarId) ?? null);
    const upper = r.vote.upperStarId === null ? null : (starMap.get(r.vote.upperStarId) ?? null);
    const { lo, hi } = bracketRange(lower?.tier ?? null, upper?.tier ?? null, top);
    const span = hi - lo + 1;
    const skill = r.playerId ? (skills.get(r.playerId)?.skill ?? 0) : 0;
    const weight = voteWeight(span, skill, r.vote.pickedTier);
    const counted = !!r.playerId && !r.bannedAt && !!skills.get(r.playerId)?.cleared.has(star.id);
    e.votes.push({
      ...toVote(r.vote, starMap),
      user: { id: r.vote.userId, displayName: r.userName },
      player: r.playerSlug && r.playerName ? { slug: r.playerSlug, displayName: r.playerName } : null,
      span,
      lo,
      hi,
      weight,
      counted,
      strong: weight >= VOTES.strongWeight,
    });
  }

  for (const e of out.values()) {
    const counted = e.votes.filter((v) => v.counted);
    e.counted = counted.length;
    e.weight = counted.reduce((sum, v) => sum + v.weight, 0);
    e.consensus = consensusTier(counted.map((v) => ({ tier: v.pickedTier, weight: v.weight })), e.star.tier);
    const strong = counted.filter((v) => v.strong);
    e.flagged = strong.some((a, i) => strong.slice(i + 1).some((b) => a.hi < b.lo || b.hi < a.lo));
    e.votes.sort((a, b) => Number(b.counted) - Number(a.counted) || b.weight - a.weight);
  }
  return out;
}

function toVote(v: typeof tierVotes.$inferSelect, starMap: Map<number, VoteStarRow>): TierVote {
  const ref = (id: number | null) => {
    const s = id === null ? undefined : starMap.get(id);
    return s ? { id: s.id, slug: s.slug, stage: s.stage, name: s.name, tier: s.tier } : null;
  };
  return { lower: ref(v.lowerStarId), upper: ref(v.upperStarId), pickedTier: v.pickedTier, updatedAt: v.updatedAt };
}

/** A stored or submitted vote with its bracket stars filled in. */
export async function describeVote(db: Tx, v: Pick<TierVoteInput, "lowerStarId" | "upperStarId" | "pickedTier"> & { updatedAt?: string }): Promise<TierVote> {
  const starMap = await loadStars(db, [v.lowerStarId, v.upperStarId].filter((x): x is number => x !== null));
  return toVote({ lowerStarId: v.lowerStarId, upperStarId: v.upperStarId, pickedTier: v.pickedTier, updatedAt: v.updatedAt ?? "" } as typeof tierVotes.$inferSelect, starMap);
}

/** Every star's public vote summary, stored until the next write (src/cache.ts). */
export function voteSummaries(c: Context<AppEnv>): Promise<Record<number, VoteSummary>> {
  return cached(c, "vote-summaries", async () => {
    const all = await evaluateStars(c.var.db, null);
    return Object.fromEntries([...all].map(([id, e]) => [id, { count: e.counted, weight: e.weight, needed: e.needed, consensus: e.consensus }]));
  });
}

/**
 * Moves stars to their consensus tier where it differs, unless the tier is locked, the star is
 * archived, or the counted votes weigh less than the star needs (weightNeeded). Logged as star.consensus.
 */
export async function applyConsensus(tx: Tx, starIds: number[], actorId: number | null) {
  const evaluated = await evaluateStars(tx, starIds);
  for (const e of evaluated.values()) {
    const s = e.star;
    if (s.archivedAt || s.tierLocked || e.weight < e.needed - 1e-9 || e.consensus === null || e.consensus === s.tier) continue;
    await tx.update(stars).set({ tier: e.consensus, updatedAt: sql`(CURRENT_TIMESTAMP)` }).where(eq(stars.id, s.id));
    await logAction(tx, actorId, "star.consensus", { type: "star", id: s.id }, { tier: s.tier }, { tier: e.consensus, votes: e.counted, weight: Math.round(e.weight * 100) / 100 });
  }
}

/** What changed, for recount(): every star whose votes may now weigh or count differently is recounted. */
export interface RecountScope {
  /** Players whose clears, ban or account changed: the stars their accounts voted on, and the stars they cleared (clear counts set the weight a star needs). */
  playerIds?: number[];
  /** Accounts that lost or changed their player: the stars they voted on. */
  userIds?: number[];
  /** Stars whose tier changed by hand, or that were archived or restored: votes bracketed by them (span) and votes by their clearers (skill level). */
  movedStarIds?: number[];
  /** Recounted as well. */
  alsoStarIds?: number[];
  /** Left where they are (a mod just set their tier by hand; the next vote on them recounts them). */
  skipStarIds?: number[];
}

/**
 * Recounts the stars a change can affect (RecountScope) and moves them to their consensus. One level
 * only: a star this moves doesn't recount the votes bracketed by it; the next vote there does.
 */
export async function recount(tx: Tx, scope: RecountScope, actorId: number | null) {
  const ids = (xs?: number[]) => [...new Set((xs ?? []).filter((x) => Number.isInteger(x) && x > 0))];
  const playerIds = ids(scope.playerIds);
  const userIds = ids(scope.userIds);
  const moved = ids(scope.movedStarIds);
  if (moved.length) {
    const clearers = await tx.select({ playerId: records.playerId }).from(records).where(inArray(records.starId, moved));
    playerIds.push(...ids(clearers.map((r) => r.playerId)).filter((id) => !playerIds.includes(id)));
  }
  const found = new Set(ids(scope.alsoStarIds));
  const add = (rows: { starId: number }[]) => rows.forEach((r) => found.add(r.starId));
  if (playerIds.length) {
    add(await tx.select({ starId: tierVotes.starId }).from(tierVotes).innerJoin(users, eq(tierVotes.userId, users.id)).where(inArray(users.playerId, playerIds)));
    add(
      await tx
        .selectDistinct({ starId: tierVotes.starId })
        .from(tierVotes)
        .innerJoin(records, eq(records.starId, tierVotes.starId))
        .where(inArray(records.playerId, playerIds)),
    );
  }
  if (userIds.length) add(await tx.select({ starId: tierVotes.starId }).from(tierVotes).where(inArray(tierVotes.userId, userIds)));
  if (moved.length) {
    add(await tx.select({ starId: tierVotes.starId }).from(tierVotes).where(or(inArray(tierVotes.lowerStarId, moved), inArray(tierVotes.upperStarId, moved))));
  }
  const skip = new Set(ids(scope.skipStarIds));
  await applyConsensus(tx, [...found].filter((id) => !skip.has(id)), actorId);
}

/**
 * After a player's clears change, their skill level, which of their votes count and how much weight
 * the stars they cleared need may change, so those stars are recounted (plus `alsoStarIds`, e.g. the
 * star just cleared).
 */
export async function recountForPlayers(tx: Tx, playerIds: number[], actorId: number | null, alsoStarIds: number[] = []) {
  await recount(tx, { playerIds, alsoStarIds }, actorId);
}

/**
 * Checks a vote from a request body. Bracket stars must be the voter's own approved clears (a voter
 * with no player can only leave both ends open), and the picked tier must lie inside the bracket.
 * An open top allows one tier above the current top, since a harder star starts a new tier.
 */
export async function parseVote(db: Tx, v: unknown, opts: { starId: number | null; playerId: number | null }): Promise<TierVoteInput> {
  if (!v || typeof v !== "object" || Array.isArray(v)) fail(400, "Expected a tier vote");
  const body = v as Record<string, unknown>;
  const ref = (key: string): number | null => {
    const x = body[key];
    if (x === null || x === undefined) return null;
    if (!Number.isInteger(x)) fail(400, `${key} must be a star id or null`);
    return x as number;
  };
  const lowerStarId = ref("lowerStarId");
  const upperStarId = ref("upperStarId");
  const pickedTier = body.pickedTier;
  if (!Number.isInteger(pickedTier) || (pickedTier as number) < MIN_TIER) fail(400, "Pick a tier");

  const ends = [lowerStarId, upperStarId].filter((x): x is number => x !== null);
  if (opts.starId !== null && ends.includes(opts.starId)) fail(400, "A star can't be compared with itself");
  if (ends.length) {
    if (!opts.playerId) fail(400, "Compare only with stars you've cleared");
    const mine = await db
      .select({ starId: records.starId })
      .from(records)
      .innerJoin(stars, eq(records.starId, stars.id))
      .where(and(eq(records.playerId, opts.playerId), eq(records.status, "approved"), isNull(stars.archivedAt), inArray(records.starId, ends)));
    const have = new Set(mine.map((m) => m.starId));
    if (ends.some((id) => !have.has(id))) fail(400, "Compare only with stars you've cleared");
  }
  const [starMap, top] = await Promise.all([loadStars(db, ends), topTier(db)]);
  const lo = lowerStarId === null ? MIN_TIER : starMap.get(lowerStarId)!.tier;
  const hi = upperStarId === null ? top + 1 : starMap.get(upperStarId)!.tier;
  if (lo > hi) fail(400, "The bracket is upside down: the easier star is in a higher tier than the harder one");
  if ((pickedTier as number) < lo || (pickedTier as number) > hi) fail(400, `Pick a tier inside your bracket (${lo}–${hi})`);
  return { lowerStarId, upperStarId, pickedTier: pickedTier as number };
}

/** Stores a user's vote on a star, replacing an earlier one. */
export async function saveVote(tx: Tx, userId: number, starId: number, v: TierVoteInput) {
  await tx
    .insert(tierVotes)
    .values({ userId, starId, ...v })
    .onConflictDoUpdate({
      target: [tierVotes.userId, tierVotes.starId],
      set: { lowerStarId: v.lowerStarId, upperStarId: v.upperStarId, pickedTier: v.pickedTier, updatedAt: sql`(CURRENT_TIMESTAMP)` },
    });
}

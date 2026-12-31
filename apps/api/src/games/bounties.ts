// The bounty board (docs/GAMES.md, item 10): the site's own bounties, players adding coins, and
// paying or refunding them. A pot always ends up in one place: with whoever claimed it, or back
// with the players who put it up.
import { addDays, canUse, GAMES, inWholeTiers, isFresh, mondayOf, parseUtc, sitePot, tierCenter, utcDay, type BountyBoard } from "@kaizo/shared";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { randomToken } from "../auth/crypto";
import { cached } from "../cache";
import type { Db } from "../db/client";
import { bounties, players, records, rewards, stars, submissions, users } from "../db/schema";
import { randomPick } from "../hackClear";
import { fail, nowIso } from "../http";
import type { Tx } from "../routes/mod/common";
import { pay, spend, starNotes, type Owed } from "./wallet";

type BountyRow = typeof bounties.$inferSelect;

/** Stored to the second, like a submission's time, so "submitted after it started" compares fairly. */
const start = (now: number) => new Date(Math.floor(now / 1000) * 1000).toISOString();
const end = (now: number) => new Date(Date.parse(start(now)) + GAMES.bounties.days * 24 * 60 * 60 * 1000).toISOString();
const starFields = { id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, tier: stars.tier };

/** Pays the open bounties of these stars that can be claimed now. Call after any submission or clear of theirs changes. True if one was paid. */
export async function settleBounties(tx: Tx, starIds: number[]): Promise<boolean> {
  if (!starIds.length) return false;
  const open = await tx
    .select()
    .from(bounties)
    .where(and(inArray(bounties.starId, [...new Set(starIds)]), isNull(bounties.closedAt)));
  return [...(await decide(tx, open)).values()].includes("paid");
}

type Outcome = "paid" | "waiting" | "unclaimed";

/**
 * Finds who gets each bounty: the first to submit a fresh clear while it ran, who hadn't cleared the
 * star before and put no coins in. If the first one still waits for a mod, so does the bounty.
 * Takes them all at once, since a full hack can win several and a request may make only 50 statements.
 */
async function decide(tx: Tx, open: BountyRow[]): Promise<Map<number, Outcome>> {
  const outcome = new Map<number, Outcome>(open.map((b) => [b.id, "unclaimed"]));
  if (!open.length) return outcome;
  const starIds = open.map((b) => b.starId);
  const since = open.map((b) => b.startsAt.slice(0, 10)).sort()[0]!;
  const rows = await tx
    .select({ sub: submissions, user: { id: users.id, role: users.role, playerId: users.playerId }, bannedAt: players.bannedAt })
    .from(submissions)
    .innerJoin(users, eq(submissions.userId, users.id))
    .leftJoin(players, eq(users.playerId, players.id))
    .where(
      and(
        inArray(submissions.status, ["pending", "approved"]),
        sql`${submissions.createdAt} >= ${since}`,
        or(inArray(submissions.starId, starIds), isNotNull(submissions.hackClear)),
      ),
    )
    .orderBy(asc(submissions.id));
  if (!rows.length) return outcome;
  const stakes = await stakesOf(tx, open.map((b) => b.id));
  const clears = await tx
    .select({ id: records.id, starId: records.starId, playerId: records.playerId, achievedAt: records.achievedAt })
    .from(records)
    .where(and(inArray(records.starId, starIds), eq(records.status, "approved")));
  const today = utcDay(Date.now());

  const winners: { bounty: BountyRow; userId: number; submissionId: number; recordId: number }[] = [];
  for (const b of open) {
    const fresh = (achievedAt: string | null) => isFresh(achievedAt, today, b.startsAt.slice(0, 10));
    for (const { sub, user, bannedAt } of rows) {
      const at = parseUtc(sub.createdAt);
      const inRun = sub.hackClear?.stars.find((s) => s.starId === b.starId);
      const forStar = sub.hackClear ? inRun && (sub.status === "pending" || inRun.approved) : sub.starId === b.starId;
      if (!forStar || at < Date.parse(b.startsAt) || at >= Date.parse(b.endsAt) || bannedAt || !canUse(user.role, "games")) continue;
      if (stakes.some((s) => s.bountyId === b.id && s.userId === user.id)) continue;
      const clear = clears.find((r) => r.starId === b.starId && r.playerId === user.playerId);
      if (sub.status === "pending") {
        if (clear || !fresh(sub.achievedAt)) continue;
        outcome.set(b.id, "waiting");
        break;
      }
      // An approved one counts by the clear it added. Beating the star again for an event adds none.
      if (!clear || !fresh(clear.achievedAt) || (!sub.hackClear && sub.recordId !== clear.id)) continue;
      outcome.set(b.id, "paid");
      winners.push({ bounty: b, userId: user.id, submissionId: sub.id, recordId: clear.id });
      break;
    }
  }

  const owed: Owed[] = [];
  for (const submissionId of new Set(winners.map((w) => w.submissionId))) {
    const won = winners.filter((w) => w.submissionId === submissionId);
    const closed = await tx
      .update(bounties)
      .set({ closedAt: nowIso(), claimedBy: won[0]!.userId, submissionId })
      .where(and(inArray(bounties.id, won.map((w) => w.bounty.id)), isNull(bounties.closedAt)))
      .returning({ id: bounties.id, pot: bounties.pot });
    for (const { id, pot } of closed) {
      const { bounty, userId, recordId } = won.find((w) => w.bounty.id === id)!;
      const points = Math.round(tierCenter(bounty.tier) * GAMES.rewards.bounty.pointsPerRating);
      owed.push({ userId, key: `bounty:${id}`, kind: "bounty", coins: pot, points, recordId, submissionId, bountyId: id, starId: bounty.starId });
    }
  }
  await pay(tx, owed);
  return outcome;
}

/** What each player put on these bounties. */
const stakesOf = (tx: Tx, bountyIds: number[]) =>
  tx
    .select({ bountyId: rewards.bountyId, userId: rewards.userId, coins: sql<number>`-sum(${rewards.coins})` })
    .from(rewards)
    .where(and(inArray(rewards.bountyId, bountyIds), eq(rewards.kind, "stake")))
    .groupBy(rewards.bountyId, rewards.userId);

/** Gives everyone their coins back. The key makes sure that happens once. */
async function refund(tx: Tx, b: Pick<BountyRow, "id" | "starId">) {
  const stakes = await stakesOf(tx, [b.id]);
  await pay(tx, stakes.map((s) => ({ userId: s.userId, key: `refund:${b.id}`, kind: "refund", coins: s.coins, bountyId: b.id, starId: b.starId })));
}

/** Closes a bounty nobody claimed. */
async function closeUnclaimed(tx: Tx, b: Pick<BountyRow, "id" | "starId">) {
  const closed = await tx
    .update(bounties)
    .set({ closedAt: nowIso() })
    .where(and(eq(bounties.id, b.id), isNull(bounties.closedAt)))
    .returning({ id: bounties.id });
  if (closed.length) await refund(tx, b);
}

/** Closes and refunds a star's bounty when the star leaves the list. */
export async function closeStarBounty(tx: Tx, starId: number) {
  const [b] = await tx.select().from(bounties).where(and(eq(bounties.starId, starId), isNull(bounties.closedAt)));
  if (b) await closeUnclaimed(tx, b);
}

/** Opens bounties again whose winning clear was removed. Returns their stars. One whose star has a newer bounty is refunded instead. */
export async function reopenBounties(tx: Tx, ids: number[]): Promise<number[]> {
  const back: number[] = [];
  for (const b of await tx.select().from(bounties).where(inArray(bounties.id, ids))) {
    const [newer] = await tx.select({ id: bounties.id }).from(bounties).where(and(eq(bounties.starId, b.starId), isNull(bounties.closedAt), ne(bounties.id, b.id)));
    await tx
      .update(bounties)
      .set({ claimedBy: null, submissionId: null, ...(newer ? {} : { closedAt: null }) })
      .where(eq(bounties.id, b.id));
    if (newer) await refund(tx, b);
    else back.push(b.starId);
  }
  return back;
}

/** Puts a player's coins on a star: on its open bounty, or a new one. */
export async function addStake(db: Db, userId: number, starId: number, coins: number, now = Date.now()) {
  return db.transaction(async (tx) => {
    const [star] = await tx.select({ tier: stars.tier, archivedAt: stars.archivedAt }).from(stars).where(eq(stars.id, starId));
    if (!star || star.archivedAt) fail(404, "Star not found");
    let [open] = await tx.select().from(bounties).where(and(eq(bounties.starId, starId), isNull(bounties.closedAt)));
    if (open && Date.parse(open.endsAt) <= now) fail(409, "This bounty has just ended. Try again tomorrow.");
    open ??= (await tx.insert(bounties).values({ starId, source: "player", pot: 0, tier: star.tier, startsAt: start(now), endsAt: end(now) }).returning())[0]!;
    const note = (await starNotes(tx, [starId])).get(starId);
    if (!(await spend(tx, userId, { key: `stake:${open.id}:${randomToken()}`, kind: "stake", coins, note, bountyId: open.id }))) fail(409, "You don't have that many coins");
    await tx.update(bounties).set({ pot: sql`${bounties.pot} + ${coins}` }).where(eq(bounties.id, open.id));
    return open.id;
  });
}

/** Refunds bounties that ran out or whose star was archived, unless one still waits for a mod. A few at a time; safe to run twice. */
export async function closeDueBounties(db: Db, now = Date.now()) {
  const due = await db
    .select({ bounty: bounties, archivedAt: stars.archivedAt })
    .from(bounties)
    .innerJoin(stars, eq(bounties.starId, stars.id))
    .where(and(isNull(bounties.closedAt), or(lte(bounties.endsAt, new Date(now).toISOString()), isNotNull(stars.archivedAt))))
    .orderBy(asc(bounties.endsAt))
    .limit(3);
  for (const { bounty, archivedAt } of due)
    await db.transaction(async (tx) => {
      if (archivedAt || (await decide(tx, [bounty])).get(bounty.id) === "unclaimed") await closeUnclaimed(tx, bounty);
    });
}

/**
 * Keeps a site bounty in each tier range. One that was claimed or ran out is replaced the Monday
 * after, so the board changes once a week. Safe to run as often as you like.
 */
export async function topUpBounties(db: Db, now = Date.now()) {
  const monday = mondayOf(utcDay(now));
  const recent = await db
    .select({ tier: bounties.tier })
    .from(bounties)
    .where(and(eq(bounties.source, "site"), or(isNull(bounties.closedAt), gte(bounties.closedAt, monday), gte(bounties.startsAt, monday))));
  const missing = GAMES.bounties.siteTiers.filter((range) => !recent.some((b) => inWholeTiers(b.tier, range)));
  if (!missing.length) return;
  const starId = sql.raw('"stars"."id"');
  const pool = await db
    .select({
      id: stars.id,
      tier: stars.tier,
      download: sql<number>`exists (select 1 from star_hacks sh join hacks h on h.id = sh.hack_id where sh.star_id = ${starId} and h.url is not null)`,
      had: sql<number>`exists (select 1 from bounties b where b.star_id = ${starId} and b.source = 'site')`,
    })
    .from(stars)
    .where(
      and(
        isNull(stars.archivedAt),
        sql`(select count(*) from records r join players p on p.id = r.player_id where r.star_id = ${starId} and r.status = 'approved' and p.banned_at is null) = 1`,
        sql`not exists (select 1 from bounties b where b.star_id = ${starId} and b.closed_at is null)`,
      ),
    );
  const picks = missing.flatMap((range) => {
    const fits = pool.filter((s) => inWholeTiers(s.tier, range));
    // Fewer demands when nothing fits them all.
    const choices = [fits.filter((s) => s.download && !s.had), fits.filter((s) => s.download), fits].find((list) => list.length);
    return choices ? randomPick(choices, 1) : [];
  });
  if (!picks.length) return;
  await db.transaction(async (tx) => {
    // Someone else may have topped it up since the check above.
    const have = await tx.select({ tier: bounties.tier }).from(bounties).where(and(eq(bounties.source, "site"), isNull(bounties.closedAt)));
    const still = picks.filter((s) => !have.some((b) => GAMES.bounties.siteTiers.some((range) => inWholeTiers(b.tier, range) && inWholeTiers(s.tier, range))));
    if (still.length)
      await tx
        .insert(bounties)
        .values(still.map((s) => ({ starId: s.id, source: "site" as const, pot: sitePot(s.tier), tier: s.tier, startsAt: start(now), endsAt: end(now) })))
        .onConflictDoNothing();
  });
}

/** The board: open bounties, biggest first, and the last claims. Stored until a game write or the next day. */
export function bountyBoard(c: Context<AppEnv>): Promise<BountyBoard> {
  const db = c.var.db;
  return cached(
    c,
    `bounties:${utcDay(Date.now())}`,
    async () => {
      await closeDueBounties(db);
      await topUpBounties(db);
      const [open, claimed] = await Promise.all([
        db
          .select({ bounty: bounties, star: starFields })
          .from(bounties)
          .innerJoin(stars, eq(bounties.starId, stars.id))
          .where(and(isNull(bounties.closedAt), isNull(stars.archivedAt)))
          .orderBy(desc(bounties.pot), asc(bounties.endsAt)),
        db
          .select({ bounty: bounties, star: starFields, player: { slug: players.slug, displayName: players.displayName } })
          .from(bounties)
          .innerJoin(stars, eq(bounties.starId, stars.id))
          .innerJoin(users, eq(bounties.claimedBy, users.id))
          .innerJoin(players, eq(users.playerId, players.id))
          .where(and(isNotNull(bounties.closedAt), gte(bounties.closedAt, addDays(utcDay(Date.now()), -365)), isNull(players.bannedAt)))
          .orderBy(desc(bounties.closedAt))
          .limit(20),
      ]);
      const stakes = open.length ? await stakesOf(db, open.map((o) => o.bounty.id)) : [];
      const names = stakes.length
        ? await db
            .select({ id: users.id, account: users.displayName, slug: players.slug, name: players.displayName })
            .from(users)
            .leftJoin(players, eq(users.playerId, players.id))
            .where(inArray(users.id, [...new Set(stakes.map((s) => s.userId))]))
        : [];
      const nameOf = new Map(names.map((n) => [n.id, { slug: n.slug, displayName: n.name ?? n.account }]));
      return {
        open: open.map(({ bounty: b, star }) => {
          const own = stakes.filter((s) => s.bountyId === b.id).sort((x, y) => y.coins - x.coins);
          return {
            id: b.id,
            star,
            pot: b.pot,
            sitePot: b.pot - own.reduce((sum, s) => sum + s.coins, 0),
            stakes: own.map((s) => ({ player: nameOf.get(s.userId)!, coins: s.coins })),
            startsAt: b.startsAt,
            endsAt: b.endsAt,
          };
        }),
        claims: claimed.map(({ bounty: b, star, player }) => ({ id: b.id, star, pot: b.pot, player, claimedAt: b.closedAt! })),
      };
    },
    "games",
  );
}

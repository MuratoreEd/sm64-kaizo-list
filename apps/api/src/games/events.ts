// Daily and weekly stars (docs/GAMES.md, item 5): picking them, and who has cleared them.
import { addDays, eventOpen, eventRunning, eventsDue, eventTiers, GAMES, mondayOf, utcDay, type EventToMake, type StarEvent, type StarEvents } from "@kaizo/shared";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, max, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { cached } from "../cache";
import type { Db } from "../db/client";
import { players, rewards, starEvents, stars, submissions, users } from "../db/schema";
import { randomPick } from "../hackClear";
import type { Tx } from "../routes/mod/common";

const slotKey = (e: Pick<EventToMake, "kind" | "slot" | "startsAt">) => `${e.kind}|${e.slot}|${e.startsAt}`;
const eventStar = { id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name };

/**
 * Picks the stars for this week and the next few days where there's none yet, and again for a pick
 * whose star was archived before its day came. Safe to run twice, or twice at once.
 */
export async function ensureEvents(db: Db, now = Date.now()) {
  const today = utcDay(now);
  const existing = await db
    .select({ event: starEvents, archivedAt: stars.archivedAt })
    .from(starEvents)
    .innerJoin(stars, eq(starEvents.starId, stars.id))
    .where(gte(starEvents.startsAt, mondayOf(today)));
  const gone = existing.filter((e) => e.archivedAt && Date.parse(e.event.startsAt) > now).map((e) => e.event.id);
  const have = new Set(existing.filter((e) => !gone.includes(e.event.id)).map((e) => slotKey(e.event)));
  const missing = eventsDue(today).filter((e) => !have.has(slotKey(e)));
  if (!missing.length) return;
  if (gone.length) await db.delete(starEvents).where(inArray(starEvents.id, gone));
  const picks = await pickStars(db, missing);
  if (picks.length) await db.insert(starEvents).values(picks).onConflictDoNothing();
}

/** A random star for each event: with a few clears, a video and a download, and not used lately. */
export async function pickStars(db: Db, events: EventToMake[], without: number[] = []) {
  const top = Math.max(...events.map((e) => eventTiers(e.slot, e.startsAt).to));
  const [pool, used] = await Promise.all([
    db
      .select({
        id: stars.id,
        tier: stars.tier,
        good: sql<number>`(
          (select count(*) from records r join players p on p.id = r.player_id
            where r.star_id = ${sql.raw('"stars"."id"')} and r.status = 'approved' and p.banned_at is null) >= ${GAMES.events.minClears}
          and exists (select 1 from records r where r.star_id = ${sql.raw('"stars"."id"')} and r.status = 'approved' and r.video_url is not null)
          and exists (select 1 from star_hacks sh join hacks h on h.id = sh.hack_id where sh.star_id = ${sql.raw('"stars"."id"')} and h.url is not null)
        )`,
      })
      .from(stars)
      .where(and(isNull(stars.archivedAt), lte(stars.tier, top))),
    db.select({ starId: starEvents.starId, last: max(starEvents.startsAt) }).from(starEvents).groupBy(starEvents.starId),
  ]);
  const lastUsed = new Map(used.map((u) => [u.starId, u.last!]));
  const taken = new Set(without);
  return events.flatMap((e) => {
    const day = e.startsAt.slice(0, 10);
    const { from, to } = eventTiers(e.slot, day);
    const free = pool.filter((s) => s.tier >= from && s.tier <= to && !taken.has(s.id));
    const rested = free.filter((s) => (lastUsed.get(s.id) ?? "") < addDays(day, -GAMES.events.repeatDays));
    // Fewer demands when nothing fits them all, so there's always a star.
    const choices = [rested.filter((s) => s.good), rested, free].find((list) => list.length);
    const [star] = choices ? randomPick(choices, 1) : [];
    if (!star) return [];
    taken.add(star.id);
    return [{ ...e, starId: star.id, tier: star.tier }];
  });
}

/** Events a clear can be submitted for right now, the most valuable first. */
export async function openEvents(db: Tx, now = Date.now()) {
  const rows = await db
    .select()
    .from(starEvents)
    .where(and(lte(starEvents.startsAt, new Date(now).toISOString()), gt(starEvents.endsAt, addDays(utcDay(now), -1))));
  return rows.filter((e) => eventOpen(e, now)).sort((a, b) => Number(b.kind === "weekly") - Number(a.kind === "weekly") || b.tier - a.tier);
}

/** The running events and the last few weeks' ones, with who cleared them. Stored until a game write or the next day. */
export function starEventList(c: Context<AppEnv>): Promise<StarEvents> {
  const db = c.var.db;
  const now = Date.now();
  return cached(
    c,
    `events:${utcDay(now)}`,
    async () => {
      await ensureEvents(db, now);
      const rows = await db
        .select({ event: starEvents, star: eventStar })
        .from(starEvents)
        .innerJoin(stars, eq(starEvents.starId, stars.id))
        .where(and(lte(starEvents.startsAt, new Date(now).toISOString()), isNull(stars.archivedAt)))
        .orderBy(desc(starEvents.startsAt), asc(starEvents.kind), asc(starEvents.tier))
        .limit(40);
      const entries = await loadEntries(db, rows.map((r) => r.event));
      const all = rows.map(
        ({ event, star }): StarEvent => ({
          id: event.id,
          kind: event.kind,
          slot: event.slot,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          star: { ...star, tier: event.tier },
          entries: entries.get(event.id) ?? [],
        }),
      );
      return { current: all.filter((e) => eventRunning(e, now)), past: all.filter((e) => !eventRunning(e, now)) };
    },
    "games",
  );
}

/** Everyone paid for each event, by event id. An entry goes when its reward is revoked. */
async function loadEntries(db: Db, events: (typeof starEvents.$inferSelect)[]) {
  const out = new Map<number, StarEvent["entries"]>();
  if (!events.length) return out;
  const starOf = new Map(events.map((e) => [e.id, e.starId]));
  const rows = await db
    .select({ sub: submissions, player: { slug: players.slug, displayName: players.displayName } })
    .from(submissions)
    .innerJoin(rewards, eq(rewards.submissionId, submissions.id))
    .innerJoin(users, eq(rewards.userId, users.id))
    .innerJoin(players, eq(users.playerId, players.id))
    .where(
      and(
        inArray(submissions.eventId, events.map((e) => e.id)),
        inArray(rewards.kind, ["daily", "weekly"]),
        isNull(rewards.revokedAt),
        isNull(players.bannedAt),
      ),
    )
    .orderBy(asc(submissions.id));
  for (const { sub, player } of rows) {
    const link = sub.hackClear?.stars.find((s) => s.starId === starOf.get(sub.eventId!))?.videoUrl ?? sub.videoUrl;
    out.set(sub.eventId!, [...(out.get(sub.eventId!) ?? []), { player, videoUrl: link }]);
  }
  return out;
}

/** An account's submissions for events that aren't rejected, newest first. */
export async function myEventSubmissions(db: Tx, userId: number) {
  const rows = await db
    .select({ eventId: submissions.eventId, status: submissions.status })
    .from(submissions)
    .where(and(eq(submissions.userId, userId), isNotNull(submissions.eventId), inArray(submissions.status, ["pending", "approved"])))
    .orderBy(desc(submissions.id))
    .limit(60);
  return new Map(rows.map((r) => [r.eventId!, r.status as "pending" | "approved"]));
}

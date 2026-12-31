import { videoStart, youtubeId, type MyFirstSteps, type StarterStar } from "@kaizo/shared";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { requireUser } from "../../auth/session";
import { cached } from "../../cache";
import type { Db } from "../../db/client";
import { hacks, players, records, stars, submissions, tierVotes } from "../../db/schema";
import { summarize } from "../stars";

/** The starter stars in order, each with its download and a clear to watch. */
async function loadStarters(db: Db): Promise<StarterStar[]> {
  const rows = await db.select().from(stars).where(isNotNull(stars.starterOrder)).orderBy(asc(stars.starterOrder), asc(stars.id));
  if (!rows.length) return [];
  const summaries = await summarize(db, rows);
  const [links, videos] = await Promise.all([
    db
      .select({ id: hacks.id, abbreviation: hacks.abbreviation, name: hacks.name, url: hacks.url })
      .from(hacks)
      .where(and(isNotNull(hacks.url), inArray(hacks.id, summaries.flatMap((s) => s.hacks.map((h) => h.id))))),
    db
      .select({ starId: records.starId, url: records.videoUrl })
      .from(records)
      .innerJoin(players, eq(records.playerId, players.id))
      .where(and(inArray(records.starId, rows.map((r) => r.id)), eq(records.status, "approved"), isNotNull(records.videoUrl), isNull(players.bannedAt)))
      .orderBy(asc(records.completionOrder), asc(records.id)),
  ]);
  return summaries.map((s, i) => {
    const own = videos.flatMap((v) => (v.starId === s.id && v.url ? [v.url] : []));
    const onYoutube = own.filter((u) => youtubeId(u));
    const downloads: StarterStar["downloads"] = [];
    for (const h of links)
      if (s.hacks.some((x) => x.id === h.id) && !downloads.some((d) => d.url === h.url)) downloads.push({ name: h.name ?? h.abbreviation, url: h.url! });
    return {
      ...s,
      archived: rows[i]!.archivedAt !== null,
      howTo: rows[i]!.howTo,
      downloads,
      // Best is a video of just this star; one that starts partway is part of a longer run.
      videoUrl: onYoutube.find((u) => videoStart(u) === 0) ?? onYoutube[0] ?? own[0] ?? null,
    };
  });
}

export const firstStepsRoute = new Hono<AppEnv>()
  .get("/", async (c) => c.json(await cached(c, "first-steps", () => loadStarters(c.var.db))))

  /** How far you are, apart from the steps you tick yourself. */
  .get("/me", async (c) => {
    const user = requireUser(c.var.user);
    const db = c.var.db;
    const [clears, waiting, votes] = await Promise.all([
      user.playerId
        ? db
            .select({ id: stars.id, archivedAt: stars.archivedAt, starter: stars.starterOrder })
            .from(records)
            .innerJoin(stars, eq(records.starId, stars.id))
            .where(and(eq(records.playerId, user.playerId), eq(records.status, "approved"), or(isNull(stars.archivedAt), isNotNull(stars.starterOrder))))
        : [],
      db
        .select({ starId: submissions.starId, hackClear: submissions.hackClear })
        .from(submissions)
        .where(and(eq(submissions.userId, user.id), eq(submissions.status, "pending"))),
      db.select({ id: tierVotes.id }).from(tierVotes).where(eq(tierVotes.userId, user.id)).limit(1),
    ]);
    return c.json({
      starters: clears.filter((r) => r.starter !== null).map((r) => r.id),
      pending: waiting.flatMap((w) => (w.hackClear ? w.hackClear.stars.map((s) => s.starId) : w.starId === null ? [] : [w.starId])),
      listed: clears.some((r) => r.archivedAt === null && r.starter === null),
      voted: votes.length > 0,
    } satisfies MyFirstSteps);
  });

import type { HackDetail } from "@kaizo/shared";
import { asc, count, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { cached } from "../cache";
import type { Db } from "../db/client";
import { hacks, starHacks, stars } from "../db/schema";

export const hacksRoute = new Hono<AppEnv>().get("/", async (c) => {
  return c.json(await cached(c, "hacks", () => loadHacks(c.var.db)));
});

async function loadHacks(db: Db): Promise<HackDetail[]> {
  const rows = await db
    .select({ hack: hacks, linked: count(starHacks.starId), starCount: sql<number>`count(case when ${stars.id} is not null and ${stars.archivedAt} is null then 1 end)` })
    .from(hacks)
    .leftJoin(starHacks, eq(starHacks.hackId, hacks.id))
    .leftJoin(stars, eq(stars.id, starHacks.starId))
    .groupBy(hacks.id)
    .orderBy(asc(hacks.abbreviation));
  return rows.map(({ hack, linked, starCount }): HackDetail => ({
    id: hack.id,
    abbreviation: hack.abbreviation,
    name: hack.name,
    creators: hack.creators,
    url: hack.url,
    starCount,
    archivedStarCount: linked - starCount,
  }));
}

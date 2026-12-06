import type { HackDetail } from "@kaizo/shared";
import { asc, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { hacks, starHacks } from "../db/schema";

export const hacksRoute = new Hono<AppEnv>().get("/", async (c) => {
  const rows = await c.var.db
    .select({ hack: hacks, starCount: count(starHacks.starId) })
    .from(hacks)
    .leftJoin(starHacks, eq(starHacks.hackId, hacks.id))
    .groupBy(hacks.id)
    .orderBy(asc(hacks.abbreviation));
  return c.json(
    rows.map(({ hack, starCount }): HackDetail => ({
      id: hack.id,
      abbreviation: hack.abbreviation,
      name: hack.name,
      creators: hack.creators,
      url: hack.url,
      starCount,
    })),
  );
});

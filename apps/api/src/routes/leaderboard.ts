import { Hono } from "hono";
import type { AppEnv } from "../app";
import { fail } from "../http";
import { computeLeaderboard, parseSection } from "../points";

export const leaderboardRoute = new Hono<AppEnv>()
  /** ?list=main|extended|ultra for one section; omit for the whole list. */
  .get("/", async (c) => {
    const list = c.req.query("list");
    const section = parseSection(list);
    if (list && list !== "all" && !section) fail(400, "Unknown list");
    return c.json(await computeLeaderboard(c.var.db, section));
  });

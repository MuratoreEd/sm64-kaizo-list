import { Hono } from "hono";
import type { AppEnv } from "../app";
import { leaderboard } from "../points";

export const leaderboardRoute = new Hono<AppEnv>()
  /** The whole list's board. (The per-section boards went with the sections.) */
  .get("/", async (c) => c.json(await leaderboard(c)));

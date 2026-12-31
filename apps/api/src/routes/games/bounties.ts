import { GAMES } from "@kaizo/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { requireUser } from "../../auth/session";
import { gamesChanged } from "../../cache";
import { players } from "../../db/schema";
import { addStake, bountyBoard } from "../../games/bounties";
import { fail, jsonBody } from "../../http";
import { id } from "../mod/common";

export const bountiesRoute = new Hono<AppEnv>()
  .get("/", async (c) => c.json(await bountyBoard(c)))

  /** Put your own coins on a star. */
  .post("/", async (c) => {
    gamesChanged(c);
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    const starId = id(body, "starId");
    const { coins } = body;
    if (typeof coins !== "number" || !Number.isInteger(coins) || coins < GAMES.bounties.minStake) fail(400, `Put up at least ${GAMES.bounties.minStake} coins`);
    if (user.playerId) {
      const [p] = await c.var.db.select({ bannedAt: players.bannedAt }).from(players).where(eq(players.id, user.playerId));
      if (p?.bannedAt) fail(403, "You're banned from the list.");
    }
    return c.json({ id: await addStake(c.var.db, user.id, starId, coins) }, 201);
  });

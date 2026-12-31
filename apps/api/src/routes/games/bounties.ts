import { GAMES } from "@kaizo/shared";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { requireUser } from "../../auth/session";
import { gamesChanged } from "../../cache";
import { addStake, bountyBoard } from "../../games/bounties";
import { refuseBanned } from "../../games/players";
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
    await refuseBanned(c.var.db, user);
    return c.json({ id: await addStake(c.var.db, user.id, starId, coins) }, 201);
  });

import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { gamesChanged, listUnchanged } from "../../cache";
import { guessToday, takeGuess } from "../../games/guess";
import { fail, intParam, jsonBody } from "../../http";

/** Works logged out too: then the browser keeps the score. */
export const guessRoute = new Hono<AppEnv>()
  /** Today's clips. Never says which stars they are. */
  .get("/today", async (c) => c.json(await guessToday(c.var.db, c.var.user?.id ?? null)))

  .post("/:day{[0-9]{4}-[0-9]{2}-[0-9]{2}}/:round", async (c) => {
    listUnchanged(c); // by far the most common write on the site
    const { guess } = await jsonBody(c);
    if (typeof guess !== "number" || !Number.isInteger(guess) || guess < 1 || guess > 99) fail(400, "Guess a tier");
    const { answer, finished } = await takeGuess(c.var.db, c.var.user?.id ?? null, c.req.param("day"), intParam(c, "round"), guess);
    if (finished) gamesChanged(c); // the season board, and bingo
    return c.json(answer);
  });

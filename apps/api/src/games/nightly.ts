// What the Cloudflare cron trigger runs just after midnight UTC (wrangler.toml).
import { addDays, GAMES, utcDay } from "@kaizo/shared";
import { lt } from "drizzle-orm";
import type { Db } from "../db/client";
import { authStates, sessions } from "../db/schema";
import { nowIso } from "../http";
import { clearGamesCache } from "../cache";
import { closeDueBounties, topUpBounties } from "./bounties";
import { ensureEvents } from "./events";
import { ensureGuessDays } from "./guess";
import { closeSeason } from "./seasons";

export async function nightly(db: Db) {
  const jobs = {
    events: () => ensureEvents(db),
    season: () => closeSeason(db),
    refunds: () => closeDueBounties(db),
    bounties: () => topUpBounties(db),
    guess: () => ensureGuessDays(db, Array.from({ length: GAMES.guess.aheadDays + 1 }, (_, i) => addDays(utcDay(Date.now()), i))),
    cache: () => clearGamesCache(db),
    sessions: () => db.delete(sessions).where(lt(sessions.expiresAt, nowIso())),
    logins: () => db.delete(authStates).where(lt(authStates.expiresAt, nowIso())),
  };
  // One failing job mustn't stop the others.
  for (const [name, run] of Object.entries(jobs)) {
    try {
      await run();
    } catch (err) {
      console.error(`nightly: ${name} failed`, err);
    }
  }
}

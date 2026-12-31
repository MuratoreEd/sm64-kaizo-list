// What the Cloudflare cron triggers run just after midnight UTC (wrangler.toml).
import { addDays, GAMES, utcDay } from "@kaizo/shared";
import { lt } from "drizzle-orm";
import type { Db } from "../db/client";
import { authStates, sessions } from "../db/schema";
import { nowIso } from "../http";
import { clearGamesCache } from "../cache";
import { closeDueBounties, topUpBounties } from "./bounties";
import { advanceDueDuels } from "./duels";
import { ensureEvents } from "./events";
import { ensureGuessDays } from "./guess";
import { settleMonthly } from "./monthly";
import { closeSeason } from "./seasons";

/** The second trigger: these have a run of their own, since one may make only 50 requests to the database. */
export const LATER_CRON = "12 0 * * *";
export const nightlyLater = (db: Db) => run({ monthly: () => settleMonthly(db), duels: () => advanceDueDuels(db), cache: () => clearGamesCache(db) });

export const nightly = (db: Db) =>
  run({
    events: () => ensureEvents(db),
    season: () => closeSeason(db),
    refunds: () => closeDueBounties(db),
    bounties: () => topUpBounties(db),
    guess: () => ensureGuessDays(db, Array.from({ length: GAMES.guess.aheadDays + 1 }, (_, i) => addDays(utcDay(Date.now()), i))),
    cache: () => clearGamesCache(db),
    sessions: () => db.delete(sessions).where(lt(sessions.expiresAt, nowIso())),
    logins: () => db.delete(authStates).where(lt(authStates.expiresAt, nowIso())),
  });

async function run(jobs: Record<string, () => Promise<unknown>>) {
  // One failing job mustn't stop the others.
  for (const [name, job] of Object.entries(jobs)) {
    try {
      await job();
    } catch (err) {
      console.error(`nightly: ${name} failed`, err);
    }
  }
}

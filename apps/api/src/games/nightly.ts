// What the Cloudflare cron trigger runs just after midnight UTC (wrangler.toml).
import { lt } from "drizzle-orm";
import type { Db } from "../db/client";
import { authStates, sessions } from "../db/schema";
import { nowIso } from "../http";
import { ensureEvents } from "./events";
import { closeSeason } from "./seasons";

export async function nightly(db: Db) {
  const jobs = {
    events: () => ensureEvents(db),
    season: () => closeSeason(db),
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

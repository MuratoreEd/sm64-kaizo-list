// Who may take part in a game that others see.
import { eq } from "drizzle-orm";
import type { SessionUser } from "../auth/session";
import type { Db } from "../db/client";
import { players } from "../db/schema";
import { fail } from "../http";

/** Refuses an account whose player is banned. */
export async function refuseBanned(db: Db, user: SessionUser) {
  if (!user.playerId) return;
  const [p] = await db.select({ bannedAt: players.bannedAt }).from(players).where(eq(players.id, user.playerId));
  if (p?.bannedAt) fail(403, "You're banned from the list.");
}

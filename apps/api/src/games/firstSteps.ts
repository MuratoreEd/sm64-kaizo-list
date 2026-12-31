// Paying for First Steps (docs/GAMES.md, item 7): the path for someone who has never beaten a kaizo star.
import { addDays, canUse, FIRST_STEPS, firstStepsDone, GAMES, isFresh, parseUtc, utcDay, type FirstStep, type Role } from "@kaizo/shared";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { records, stars, tierVotes } from "../db/schema";
import type { Tx } from "../routes/mod/common";
import { pay, type Owed } from "./wallet";

const key = (step: FirstStep | "finish") => `steps:${step}`;
/** What finishing is stored under. It's also the badge. */
export const FINISH_KEY = key("finish");

/**
 * Pays for the steps this player has reached, from their fresh clears. A step that was paid before is
 * left alone, so this can run after every clear and vote. Each reward notes the clears it was for,
 * and removing one of them takes it back (revoke() in settle.ts).
 *
 * The list and vote steps are for newcomers: someone who has cleared a starter star, and had nothing
 * on the list before games began.
 */
export async function settleFirstSteps(tx: Tx, user: { id: number; role: Role }, playerId: number) {
  if (!canUse(user.role, "games")) return;
  const today = utcDay(Date.now());
  const clears = await tx
    .select({ id: records.id, starId: records.starId, achievedAt: records.achievedAt, createdAt: records.createdAt, archivedAt: stars.archivedAt, starter: stars.starterOrder })
    .from(records)
    .innerJoin(stars, eq(records.starId, stars.id))
    .where(and(eq(records.playerId, playerId), eq(records.status, "approved"), or(isNull(stars.archivedAt), isNotNull(stars.starterOrder))))
    .orderBy(asc(records.id));
  const fresh = clears.filter((r) => isFresh(r.achievedAt, today));
  const starters = fresh.filter((r) => r.starter !== null);
  if (!starters.length) return;

  // A starter star may be on the list too. It counts as a starter then, not as making it onto the list.
  const onList = (r: (typeof clears)[number]) => r.archivedAt === null && r.starter === null;
  const began = addDays(GAMES.launch, -GAMES.slackDays);
  const newcomer = clears.filter(onList).every((r) => utcDay(parseUtc(r.createdAt)) >= began);
  const listed = newcomer ? fresh.filter(onList) : [];
  const [vote] = listed.length
    ? await tx
        .select({ starId: tierVotes.starId })
        .from(tierVotes)
        .where(and(eq(tierVotes.userId, user.id), inArray(tierVotes.starId, listed.map((r) => r.starId))))
        .orderBy(asc(tierVotes.id))
        .limit(1)
    : [];

  const done = firstStepsDone({ starters: starters.length, listed: listed.length > 0, voted: !!vote });
  const need = GAMES.firstSteps.starters;
  const paidSteps = FIRST_STEPS.filter((s): s is Exclude<FirstStep, "setup" | "watch"> => s !== "setup" && s !== "watch");
  const clearsFor = (s: (typeof paidSteps)[number]): number[] =>
    s === "listed" ? [listed[0]!.id] : s === "voted" ? [listed.find((r) => r.starId === vote!.starId)!.id] : starters.slice(0, need[s]).map((r) => r.id);
  const rule = GAMES.rewards.steps;
  const reached = paidSteps.filter((s) => done.has(s));
  const owed: Owed[] = reached.map((s) => ({ userId: user.id, key: key(s), kind: "steps", coins: rule.step, note: { firstStep: s, records: clearsFor(s) } }));
  if (reached.length === paidSteps.length)
    owed.push({ userId: user.id, key: FINISH_KEY, kind: "steps", coins: rule.finish, note: { firstStep: "finish", records: [...new Set(paidSteps.flatMap(clearsFor))] } });
  await pay(tx, owed);
}

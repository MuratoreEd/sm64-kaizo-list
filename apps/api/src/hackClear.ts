// Full-hack clears: one submission for every listed star of a hack, from one run (in one video or
// several parts). The submitter gives timed links to every star from Mid 7 up, and to a few easier
// stars the site picks at random (the spot checks) to show the run is really theirs; any other star
// may be linked too.
import { HACK_LINK_TIER, type HackClearData, type HackClearPlan } from "@kaizo/shared";
import { and, asc, desc, eq, inArray, isNull, max } from "drizzle-orm";
import { logActions } from "./audit";
import type { Db } from "./db/client";
import { hackSpotChecks, hacks, records, starHacks, stars, submissions } from "./db/schema";
import { fail } from "./http";
import { url, type Tx } from "./routes/mod/common";

const STALE = "The spot-check stars changed since this page loaded (opened in another tab?). Reload the page and link the new ones.";

/** Most video parts one run can be split into. */
export const MAX_PARTS = 20;

/** Stars to link: up to 3, fewer for hacks with only a few stars left to submit. */
export function spotCheckCount(open: number) {
  return open === 0 ? 0 : Math.min(3, Math.max(1, Math.floor(open / 2)));
}

export function randomPick<T>(from: T[], n: number): T[] {
  const a = [...from];
  const r = new Uint32Array(1);
  for (let i = a.length - 1; i > 0; i--) {
    crypto.getRandomValues(r);
    const j = r[0]! % (i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a.slice(0, n);
}

/**
 * The hack's listed stars, which of them this submission would cover, and the spot checks.
 * "draw" picks new spot checks (every time the form loads, so nobody can prepare for them) and
 * stores them in place of the last ones. "check" is for submitting: it uses the stored ones, so a
 * submission has to link the stars its own page load asked for.
 */
export async function hackPlan(
  db: Db,
  userId: number,
  playerId: number | null,
  hackId: number,
  mode: "draw" | "check",
): Promise<HackClearPlan> {
  const [hack] = await db.select({ id: hacks.id, abbreviation: hacks.abbreviation, name: hacks.name }).from(hacks).where(eq(hacks.id, hackId));
  if (!hack) fail(404, "Hack not found");
  const list = await db
    .select({ id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, tier: stars.tier })
    .from(stars)
    .innerJoin(starHacks, eq(starHacks.starId, stars.id))
    .where(and(eq(starHacks.hackId, hackId), isNull(stars.archivedAt)))
    .orderBy(desc(stars.tier), asc(stars.stage), asc(stars.name));
  const ids = list.map((s) => s.id);

  const cleared = new Set<number>();
  const pending = new Set<number>();
  if (ids.length) {
    if (playerId) {
      const recs = await db.select({ starId: records.starId }).from(records).where(and(eq(records.playerId, playerId), inArray(records.starId, ids)));
      for (const r of recs) cleared.add(r.starId);
    }
    const waiting = await db
      .select({ starId: submissions.starId, hackClear: submissions.hackClear })
      .from(submissions)
      .where(and(eq(submissions.userId, userId), eq(submissions.status, "pending")));
    for (const w of waiting) {
      if (w.starId !== null) pending.add(w.starId);
      for (const s of w.hackClear?.stars ?? []) pending.add(s.starId);
    }
  }

  const plan = list.map((star) => ({
    star,
    state: cleared.has(star.id) ? ("cleared" as const) : pending.has(star.id) ? ("pending" as const) : ("open" as const),
  }));
  // Stars from HACK_LINK_TIER up need a link anyway, so the spot checks come from the easier ones.
  const open = plan.filter((p) => p.state === "open" && p.star.tier < HACK_LINK_TIER).map((p) => p.star.id);
  const want = spotCheckCount(open.length);

  if (mode === "check") {
    const [pin] = await db.select().from(hackSpotChecks).where(and(eq(hackSpotChecks.userId, userId), eq(hackSpotChecks.hackId, hackId)));
    // Gone or out of date: the form was opened again elsewhere since, or a picked star got cleared.
    if (!pin || pin.starIds.length !== want || pin.starIds.some((id) => !open.includes(id)))
      fail(409, STALE);
    return { hack, stars: plan, spotCheck: pin.starIds };
  }
  const spotCheck = randomPick(open, want);
  await db
    .insert(hackSpotChecks)
    .values({ userId, hackId, starIds: spotCheck })
    .onConflictDoUpdate({ target: [hackSpotChecks.userId, hackSpotChecks.hackId], set: { starIds: spotCheck, createdAt: new Date().toISOString() } });
  return { hack, stars: plan, spotCheck };
}

export async function forgetSpotChecks(db: Db, userId: number, hackId: number) {
  await db.delete(hackSpotChecks).where(and(eq(hackSpotChecks.userId, userId), eq(hackSpotChecks.hackId, hackId)));
}

const TIME_PARAMS = ["t", "start", "time_continue"];

/** Whether a link starts partway into the video (?t=, &start=, #t=…). */
export function hasTime(link: string) {
  const u = new URL(link);
  return TIME_PARAMS.some((p) => u.searchParams.has(p)) || /(^#|&)t=./.test(u.hash);
}

/** The link without its start time, to tell whether two links are the same video. */
function withoutTime(link: string) {
  const u = new URL(link);
  for (const p of TIME_PARAMS) u.searchParams.delete(p);
  u.hash = "";
  return u.toString();
}

const label = (s: { stage: string; name: string }) => `${s.stage} – ${s.name}`;

/** Stars of the plan that need their own timed link: the spot checks and every star from HACK_LINK_TIER up. */
export function mustLink(plan: HackClearPlan) {
  return plan.stars.filter((p) => p.state === "open" && (p.star.tier >= HACK_LINK_TIER || plan.spotCheck.includes(p.star.id)));
}

/**
 * Checks a full-hack clear from a request body against the plan: at least one video part, a link
 * for every star in mustLink (timed, unless it's a separate video), links only for stars it covers.
 */
export function parseHackClear(body: Record<string, unknown>, plan: HackClearPlan): HackClearData {
  const open = plan.stars.filter((p) => p.state === "open");
  if (!open.length)
    fail(409, `You already have every listed star of ${plan.hack.abbreviation} on your clears or waiting for a mod.`);
  const shown = Array.isArray(body.spotCheck) ? body.spotCheck.map(Number) : [];
  if (shown.length !== plan.spotCheck.length || plan.spotCheck.some((id) => !shown.includes(id)))
    fail(409, STALE);

  const rawParts = Array.isArray(body.videoUrls) ? body.videoUrls : [];
  const videoUrls = rawParts
    .map((v, i) => url({ [`Part ${i + 1}`]: v }, `Part ${i + 1}`))
    .filter((v): v is string => v !== null);
  if (!videoUrls.length) fail(400, "Add the link to the full run");
  if (videoUrls.length > MAX_PARTS) fail(400, `At most ${MAX_PARTS} video parts`);
  const parts = new Set(videoUrls.map(withoutTime));

  const links = new Map<number, string>();
  for (const raw of Array.isArray(body.links) ? body.links : []) {
    const l = raw as { starId?: unknown; videoUrl?: unknown };
    const entry = open.find((p) => p.star.id === Number(l?.starId));
    if (!entry) fail(400, "A link is for a star this submission doesn't cover. Reload the page and try again.");
    const link = url({ [`The link for ${label(entry.star)}`]: l.videoUrl }, `The link for ${label(entry.star)}`);
    if (link) links.set(entry.star.id, link);
  }

  for (const { star } of mustLink(plan)) {
    const id = star.id;
    const link = links.get(id) ?? fail(400, `Add a timed link for ${label(star)}`);
    if (parts.has(withoutTime(link)) && !hasTime(link))
      fail(400, `The link for ${label(star)} needs the time it starts at, e.g. ?t=1h02m30s`);
  }

  return {
    hackId: plan.hack.id,
    videoUrls,
    stars: open.map((p) => ({ starId: p.star.id, videoUrl: links.get(p.star.id) ?? null, spotCheck: plan.spotCheck.includes(p.star.id) })),
  };
}

/**
 * Adds the clears of an approved full-hack submission for `playerId`: the stars in `only` (all of
 * them when it's not given), each last in its star's completion order. Skips stars that were
 * archived or that the player has cleared since. Returns the new clears.
 *
 * A fixed handful of statements however many stars there are: on Workers each statement is a
 * request to the database, and one API request may make only 50.
 */
export async function addHackClears(
  tx: Tx,
  modId: number,
  submissionId: number,
  data: HackClearData,
  playerId: number,
  achievedAt: string | null,
  only: number[] | null,
): Promise<(typeof records.$inferSelect)[]> {
  const wanted = data.stars.filter((s) => !only || only.includes(s.starId));
  if (!wanted.length) fail(400, "Tick at least one star, or reject the submission");
  const ids = wanted.map((s) => s.starId);
  const live = new Set(
    (await tx.select({ id: stars.id }).from(stars).where(and(inArray(stars.id, ids), isNull(stars.archivedAt)))).map((s) => s.id),
  );
  const had = new Set(
    (await tx.select({ starId: records.starId }).from(records).where(and(eq(records.playerId, playerId), inArray(records.starId, ids)))).map(
      (r) => r.starId,
    ),
  );
  const toAdd = wanted.filter((s) => live.has(s.starId) && !had.has(s.starId));
  if (!toAdd.length) fail(409, "That player already has a clear on every ticked star. Reject this submission instead.");
  const added = toAdd.map((s) => s.starId);
  const lastOrder = new Map(
    (
      await tx
        .select({ starId: records.starId, order: max(records.completionOrder) })
        .from(records)
        .where(inArray(records.starId, added))
        .groupBy(records.starId)
    ).map((r) => [r.starId, r.order ?? 0]),
  );
  const created: (typeof records.$inferSelect)[] = [];
  // 50 rows × 7 values each stays far below SQLite's limit on values per statement.
  for (let i = 0; i < toAdd.length; i += 50) {
    created.push(
      ...(await tx
        .insert(records)
        .values(
          toAdd.slice(i, i + 50).map((s) => ({
            starId: s.starId,
            playerId,
            videoUrl: s.videoUrl ?? data.videoUrls[0]!,
            achievedAt,
            completionOrder: (lastOrder.get(s.starId) ?? 0) + 1,
            status: "approved" as const,
            verifiedBy: modId,
          })),
        )
        .returning()),
    );
  }
  await logActions(
    tx,
    modId,
    created.map((record) => ({ action: "record.create", entity: { type: "record", id: record.id }, before: undefined, after: record })),
  );
  const approved: HackClearData = { ...data, stars: data.stars.map((s) => ({ ...s, approved: added.includes(s.starId) })) };
  await tx.update(submissions).set({ hackClear: approved }).where(eq(submissions.id, submissionId));
  return created;
}

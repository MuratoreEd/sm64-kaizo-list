// Removing a hack and merging one hack into another, and undoing either from the history.
// Everything here is a fixed handful of statements however many stars the hack has: on Workers each
// statement is a request to the database, and one API request may make only 50.
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { logAction } from "./audit";
import { hackSpotChecks, hacks, images, levelHeaders, starHacks, stars, submissions } from "./db/schema";
import { fail } from "./http";
import { replaceHackInLevel } from "./levels";
import type { Tx } from "./routes/mod/common";

type Hack = typeof hacks.$inferSelect;
type LevelHeader = typeof levelHeaders.$inferSelect;
type Details = Partial<Pick<Hack, "name" | "creators" | "url">>;

/** What the history keeps of a removed hack (audit_log.before of hack.delete). */
interface DeletedHack {
  hack: Hack;
  /** Archived stars that were in it. */
  starIds: number[];
}

/** What the history keeps of a merge (audit_log.before of hack.merge), enough to undo it. */
interface MergedHack {
  source: Hack;
  /** Stars that were only in the source, and stars that were in both hacks. */
  movedStarIds: number[];
  sharedStarIds: number[];
  /** Level header pictures that moved to the kept hack's level, and ones it already had its own for. */
  movedHeaders: { from: string; to: string; imageId: number }[];
  droppedHeaders: LevelHeader[];
  /** Full-hack submissions of the source, and proposed stars that named it. */
  hackClearIds: number[];
  newStars: { id: number; before: string[]; after: string[] }[];
  /** The kept hack's blank details that were filled in from the source, as they were (all null). */
  details: Details;
}

const CHANGED_SINCE = "This has changed since. Revert the newer change first.";
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function abbreviationTaken(tx: Tx, abbreviation: string, exceptId = 0): Promise<boolean> {
  const rows = await tx.select({ id: hacks.id }).from(hacks).where(sql`lower(${hacks.abbreviation}) = lower(${abbreviation})`);
  return rows.some((r) => r.id !== exceptId);
}

/**
 * Removes a hack no listed star uses. Archived stars just lose it (restoring one later leaves it
 * without a hack until a mod picks one).
 */
export async function deleteHack(tx: Tx, hackId: number, actorId: number) {
  const [hack] = await tx.select().from(hacks).where(eq(hacks.id, hackId));
  if (!hack) fail(404, "Hack not found");
  const used = await tx
    .select({ id: stars.id, archivedAt: stars.archivedAt })
    .from(starHacks)
    .innerJoin(stars, eq(stars.id, starHacks.starId))
    .where(eq(starHacks.hackId, hackId));
  const listed = used.filter((s) => !s.archivedAt).length;
  if (listed)
    fail(409, `${hack.abbreviation} still has ${listed} star${listed === 1 ? "" : "s"} on the list. Merge it into another hack, or change or archive ${listed === 1 ? "that star" : "those stars"} first.`);
  await tx.delete(starHacks).where(eq(starHacks.hackId, hackId));
  await tx.delete(hackSpotChecks).where(eq(hackSpotChecks.hackId, hackId));
  await tx.delete(hacks).where(eq(hacks.id, hackId));
  const before: DeletedHack = { hack, starIds: used.map((s) => s.id) };
  await logAction(tx, actorId, "hack.delete", { type: "hack", id: hackId }, before, undefined);
}

export async function undoDeleteHack(tx: Tx, before: DeletedHack) {
  await insertAgain(tx, before.hack);
  if (!before.starIds.length) return;
  // A star restored and put in another hack since keeps what it was given.
  const back = await tx
    .select({ id: stars.id })
    .from(stars)
    .where(
      and(
        inArray(stars.id, before.starIds),
        sql`(${isNotNull(stars.archivedAt)} or not exists (select 1 from ${starHacks} where ${starHacks.starId} = ${stars.id}))`,
      ),
    );
  if (back.length) await tx.insert(starHacks).values(back.map((s) => ({ starId: s.id, hackId: before.hack.id })));
}

async function insertAgain(tx: Tx, hack: Hack) {
  const [exists] = await tx.select({ id: hacks.id }).from(hacks).where(eq(hacks.id, hack.id));
  if (exists) fail(409, "That hack already exists");
  if (await abbreviationTaken(tx, hack.abbreviation)) fail(409, `Another hack is called ${hack.abbreviation} now. Rename or remove it first.`);
  await tx.insert(hacks).values(hack);
}

/**
 * Merges `sourceId` INTO `targetId`: its stars, level header pictures and submissions move over, the
 * kept hack's blank details are filled in, then the source is deleted. Stars themselves aren't
 * merged; `duplicates` are listed stars that now appear twice in the kept hack (same stage and name).
 */
export async function mergeHack(tx: Tx, sourceId: number, targetId: number, actorId: number) {
  if (sourceId === targetId) fail(400, "Pick a different hack to merge into");
  const both = await tx.select().from(hacks).where(inArray(hacks.id, [sourceId, targetId]));
  const source = both.find((h) => h.id === sourceId);
  const target = both.find((h) => h.id === targetId);
  if (!source || !target) fail(404, "Hack not found");

  // Stars.
  const links = await tx
    .select({ starId: starHacks.starId, hackId: starHacks.hackId, stage: stars.stage, name: stars.name, archivedAt: stars.archivedAt })
    .from(starHacks)
    .innerJoin(stars, eq(stars.id, starHacks.starId))
    .where(inArray(starHacks.hackId, [sourceId, targetId]));
  const inTarget = new Set(links.filter((l) => l.hackId === targetId).map((l) => l.starId));
  const sourceStarIds = links.filter((l) => l.hackId === sourceId).map((l) => l.starId);
  const movedStarIds = sourceStarIds.filter((s) => !inTarget.has(s));
  const sharedStarIds = sourceStarIds.filter((s) => inTarget.has(s));
  await tx.delete(starHacks).where(eq(starHacks.hackId, sourceId));
  await linkStars(tx, movedStarIds, targetId);

  // Level header pictures: a level's key holds its hack ids. The kept hack's own picture wins.
  const headers = await tx.select().from(levelHeaders);
  const taken = new Set(headers.map((h) => h.level));
  const movedHeaders: MergedHack["movedHeaders"] = [];
  const droppedHeaders: LevelHeader[] = [];
  for (const h of headers) {
    const to = replaceHackInLevel(h.level, sourceId, targetId);
    if (to === null) continue;
    if (taken.has(to)) droppedHeaders.push(h);
    else {
      taken.add(to);
      movedHeaders.push({ from: h.level, to, imageId: h.imageId });
    }
  }
  if (droppedHeaders.length) await tx.delete(levelHeaders).where(inArray(levelHeaders.level, droppedHeaders.map((h) => h.level)));
  await renameLevels(tx, movedHeaders);

  // Submissions: full-hack clears hold the hack's id, proposed new stars its abbreviation.
  const hackClearIds = await moveHackClears(tx, sourceId, targetId);
  const waiting = await tx
    .select({ id: submissions.id, newStar: submissions.newStar })
    .from(submissions)
    .where(and(eq(submissions.status, "pending"), isNotNull(submissions.newStar)));
  const newStars: MergedHack["newStars"] = [];
  for (const { id, newStar } of waiting) {
    if (!newStar?.hacks.some((a) => sameName(a, source.abbreviation))) continue;
    const after = [
      ...new Set(newStar.hacks.map((a) => (sameName(a, source.abbreviation) || sameName(a, target.abbreviation) ? target.abbreviation : a))),
    ].sort();
    await tx.update(submissions).set({ newStar: { ...newStar, hacks: after } }).where(eq(submissions.id, id));
    newStars.push({ id, before: newStar.hacks, after });
  }

  const details: Details = {};
  const filled: Details = {};
  for (const key of ["name", "creators", "url"] as const) {
    if (target[key] || !source[key]) continue;
    details[key] = target[key];
    filled[key] = source[key];
  }
  if (Object.keys(filled).length) await tx.update(hacks).set(filled).where(eq(hacks.id, targetId));

  await tx.delete(hackSpotChecks).where(eq(hackSpotChecks.hackId, sourceId));
  await tx.delete(hacks).where(eq(hacks.id, sourceId));
  const before: MergedHack = { source, movedStarIds, sharedStarIds, movedHeaders, droppedHeaders, hackClearIds, newStars, details };
  await logAction(tx, actorId, "hack.merge", { type: "hack", id: targetId }, before, { ...filled, intoAbbreviation: target.abbreviation });

  const key = (l: { stage: string; name: string }) => `${l.stage} – ${l.name}`.toLowerCase();
  const listed = links.filter((l) => !l.archivedAt);
  const kept = new Set(listed.filter((l) => l.hackId === targetId).map(key));
  const moved = new Set(movedStarIds);
  const duplicates = listed.filter((l) => l.hackId === sourceId && moved.has(l.starId) && kept.has(key(l))).map((l) => `${l.stage} – ${l.name}`);
  return { abbreviation: target.abbreviation, movedStars: listed.filter((l) => l.hackId === sourceId).length, duplicates };
}

/** Splits a merged hack off again. Stars added to the kept hack since stay there. */
export async function undoMergeHack(tx: Tx, targetId: number, before: MergedHack, after: Details) {
  const { source, movedStarIds, sharedStarIds } = before;
  const [target] = await tx.select().from(hacks).where(eq(hacks.id, targetId));
  if (!target) fail(409, "The hack it was merged into no longer exists");
  const restore: Details = {};
  for (const key of ["name", "creators", "url"] as const) {
    if (!(key in before.details)) continue;
    if (target[key] !== after[key]) fail(409, CHANGED_SINCE);
    restore[key] = null;
  }
  const starIds = [...movedStarIds, ...sharedStarIds];
  if (starIds.length) {
    const still = await tx
      .select({ starId: starHacks.starId })
      .from(starHacks)
      .where(and(eq(starHacks.hackId, targetId), inArray(starHacks.starId, starIds)));
    if (still.length !== starIds.length) fail(409, "Some of its stars have been moved to another hack since. Revert those changes first.");
  }

  await insertAgain(tx, source);
  if (Object.keys(restore).length) await tx.update(hacks).set(restore).where(eq(hacks.id, targetId));
  if (movedStarIds.length) await tx.delete(starHacks).where(and(eq(starHacks.hackId, targetId), inArray(starHacks.starId, movedStarIds)));
  await linkStars(tx, starIds, source.id);

  // A picture that was changed or removed since stays as it is now.
  if (before.movedHeaders.length) {
    const now = await tx.select().from(levelHeaders).where(inArray(levelHeaders.level, before.movedHeaders.map((h) => h.to)));
    await renameLevels(
      tx,
      before.movedHeaders.filter((h) => now.some((n) => n.level === h.to && n.imageId === h.imageId)).map((h) => ({ from: h.to, to: h.from })),
    );
  }
  if (before.droppedHeaders.length) {
    const have = await tx.select({ id: images.id }).from(images).where(inArray(images.id, before.droppedHeaders.map((h) => h.imageId)));
    const back = before.droppedHeaders.filter((h) => have.some((i) => i.id === h.imageId));
    if (back.length) await tx.insert(levelHeaders).values(back).onConflictDoNothing();
  }

  if (before.hackClearIds.length) await moveHackClears(tx, targetId, source.id, before.hackClearIds);
  for (const s of before.newStars) {
    const [row] = await tx.select({ newStar: submissions.newStar, status: submissions.status }).from(submissions).where(eq(submissions.id, s.id));
    if (!row?.newStar || row.status !== "pending" || JSON.stringify(row.newStar.hacks) !== JSON.stringify(s.after)) continue;
    await tx.update(submissions).set({ newStar: { ...row.newStar, hacks: s.before } }).where(eq(submissions.id, s.id));
  }
}

async function linkStars(tx: Tx, starIds: number[], hackId: number) {
  // 200 rows × 2 values each stays far below SQLite's limit on values per statement.
  for (let i = 0; i < starIds.length; i += 200) {
    await tx.insert(starHacks).values(starIds.slice(i, i + 200).map((starId) => ({ starId, hackId }))).onConflictDoNothing();
  }
}

/** Renames level keys in one statement. No new key may be one of the old ones. */
async function renameLevels(tx: Tx, moves: { from: string; to: string }[]) {
  if (!moves.length) return;
  const cases = sql.join(moves.map((m) => sql`when ${m.from} then ${m.to}`), sql` `);
  await tx
    .update(levelHeaders)
    .set({ level: sql`case ${levelHeaders.level} ${cases} end` })
    .where(inArray(levelHeaders.level, moves.map((m) => m.from)));
}

/** Points full-hack submissions (only `ids`, when given) at another hack. Returns their ids. */
async function moveHackClears(tx: Tx, fromId: number, toId: number, ids?: number[]): Promise<number[]> {
  const rows = await tx
    .update(submissions)
    .set({ hackClear: sql`json_set(${submissions.hackClear}, '$.hackId', cast(${toId} as integer))` })
    .where(
      and(
        isNotNull(submissions.hackClear),
        sql`json_extract(${submissions.hackClear}, '$.hackId') = ${fromId}`,
        ids ? inArray(submissions.id, ids) : undefined,
      ),
    )
    .returning({ id: submissions.id });
  return rows.map((r) => r.id);
}

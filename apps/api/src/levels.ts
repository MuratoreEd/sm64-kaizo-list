// A level is a stage in a hack. Stars of one level share a header picture (level_headers), so a
// mod uploads it once instead of once per star.
import { eq } from "drizzle-orm";
import { levelHeaders, starHacks, stars } from "./db/schema";
import type { Tx } from "./routes/mod/common";

/** The level a star belongs to: its stage (trimmed, lowercased) and its hacks. Matches migration 0011. */
export function levelKey(stage: string, hackIds: number[]): string {
  return `${stage.trim().toLowerCase()}|${[...hackIds].sort((a, b) => a - b).join(",")}`;
}

/**
 * The level's key after its hack `from` is merged into `to`, or null if `from` isn't one of its hacks.
 * (The stage may itself contain "|", so the hack ids are what follows the last one.)
 */
export function replaceHackInLevel(level: string, from: number, to: number): string | null {
  const bar = level.lastIndexOf("|");
  const ids = level.slice(bar + 1).split(",").filter(Boolean).map(Number);
  if (!ids.includes(from)) return null;
  return levelKey(level.slice(0, bar), [...new Set(ids.map((id) => (id === from ? to : id)))]);
}

/** The level of a star as stored now, or null if the star doesn't exist. */
export async function starLevel(tx: Tx, starId: number): Promise<string | null> {
  const [star] = await tx.select({ stage: stars.stage }).from(stars).where(eq(stars.id, starId));
  if (!star) return null;
  const hacks = await tx.select({ id: starHacks.hackId }).from(starHacks).where(eq(starHacks.starId, starId));
  return levelKey(star.stage, hacks.map((h) => h.id));
}

export async function loadLevelHeader(tx: Tx, level: string) {
  const [row] = await tx.select().from(levelHeaders).where(eq(levelHeaders.level, level));
  return { level, imageId: row?.imageId ?? null, focusX: row?.focusX ?? 50, focusY: row?.focusY ?? 50 };
}

/** Sets (or with a null imageId, removes) a level's header picture. */
export async function applyLevelHeader(tx: Tx, level: string, p: { imageId: number | null; focusX: number; focusY: number }, actorId: number) {
  if (p.imageId === null) {
    await tx.delete(levelHeaders).where(eq(levelHeaders.level, level));
    return;
  }
  const values = { imageId: p.imageId, focusX: p.focusX, focusY: p.focusY, updatedBy: actorId, updatedAt: new Date().toISOString() };
  await tx.insert(levelHeaders).values({ level, ...values }).onConflictDoUpdate({ target: levelHeaders.level, set: values });
}

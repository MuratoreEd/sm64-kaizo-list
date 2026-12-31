import type { ArchivedStar } from "@kaizo/shared";
import { desc, eq, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { listUnchanged } from "../../cache";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { hacks, starHacks, stars } from "../../db/schema";
import { closeStarBounty } from "../../games/bounties";
import { fail, intParam, jsonBody, nowIso } from "../../http";
import { parsePlacement } from "../../images/headers";
import { applyLevelHeader, loadLevelHeader, starLevel } from "../../levels";
import { uniqueSlug } from "../../slug";
import { recount } from "../../votes";
import { bool, diff, text, tier, url, type Tx } from "./common";

/** Editable star fields as stored in the audit log. `hacks` is a sorted list of abbreviations. */
export type StarFields = {
  stage: string;
  name: string;
  tier: number;
  description: string | null;
  videoUrl: string | null;
  hacks: string[];
  /** Votes don't move a locked tier. */
  tierLocked?: boolean;
  isAnchor?: boolean;
  /** First Steps (set through PUT /mod/games/first-steps). */
  starterOrder?: number | null;
  howTo?: string | null;
  /** Header background (set through PUT /mod/stars/:id/header, not the main star form). */
  headerImageId?: number | null;
  headerFocusX?: number;
  headerFocusY?: number;
};

export async function starHackAbbrs(tx: Tx, starId: number): Promise<string[]> {
  const rows = await tx
    .select({ abbreviation: hacks.abbreviation })
    .from(starHacks)
    .innerJoin(hacks, eq(starHacks.hackId, hacks.id))
    .where(eq(starHacks.starId, starId));
  return rows.map((r) => r.abbreviation).sort();
}

/** Replaces a star's hacks, creating hacks that don't exist yet (logged as hack.create). */
export async function setStarHacks(tx: Tx, starId: number, abbrs: string[], actorId: number) {
  const ids: number[] = [];
  for (const abbr of abbrs) {
    const [existing] = await tx.select({ id: hacks.id }).from(hacks).where(sql`lower(${hacks.abbreviation}) = lower(${abbr})`);
    if (existing) {
      ids.push(existing.id);
      continue;
    }
    const [created] = await tx.insert(hacks).values({ abbreviation: abbr }).returning();
    await logAction(tx, actorId, "hack.create", { type: "hack", id: created!.id }, undefined, { abbreviation: abbr });
    ids.push(created!.id);
  }
  await tx.delete(starHacks).where(eq(starHacks.starId, starId));
  if (ids.length) await tx.insert(starHacks).values([...new Set(ids)].map((hackId) => ({ starId, hackId })));
}

export async function loadStarFields(tx: Tx, starId: number): Promise<StarFields | null> {
  const [s] = await tx.select().from(stars).where(eq(stars.id, starId));
  if (!s) return null;
  return {
    stage: s.stage,
    name: s.name,
    tier: s.tier,
    description: s.description,
    videoUrl: s.videoUrl,
    hacks: await starHackAbbrs(tx, starId),
    tierLocked: s.tierLocked,
    isAnchor: s.isAnchor,
    starterOrder: s.starterOrder,
    howTo: s.howTo,
    headerImageId: s.headerImageId,
    headerFocusX: s.headerFocusX,
    headerFocusY: s.headerFocusY,
  };
}

/** Writes star fields (any subset). */
export async function applyStarFields(tx: Tx, starId: number, fields: Partial<StarFields>, actorId: number) {
  const { hacks: hackList, ...columns } = fields;
  if (Object.keys(columns).length) {
    await tx.update(stars).set({ ...columns, updatedAt: sql`(CURRENT_TIMESTAMP)` }).where(eq(stars.id, starId));
  }
  if (hackList) await setStarHacks(tx, starId, hackList, actorId);
}

/** Adds a star with its hacks, logged as star.create. Returns the new star row. */
export async function createStar(tx: Tx, actorId: number, fields: StarFields) {
  const slug = await uniqueSlug(`${fields.stage} ${fields.name}`, "star", async (s) =>
    (await tx.select({ id: stars.id }).from(stars).where(eq(stars.slug, s))).length > 0,
  );
  const { hacks: hackList, ...columns } = fields;
  const [star] = await tx
    .insert(stars)
    .values({ ...columns, slug })
    .returning();
  await setStarHacks(tx, star!.id, hackList, actorId);
  await logAction(tx, actorId, "star.create", { type: "star", id: star!.id }, undefined, fields);
  return star!;
}

export function parseHacks(v: unknown): string[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.some((h) => typeof h !== "string")) fail(400, "hacks must be a list of abbreviations");
  const list = [...new Set((v as string[]).map((h) => h.trim()).filter(Boolean))];
  if (list.length === 0) fail(400, "A star needs at least one hack");
  if (list.some((h) => h.length > 30)) fail(400, "Hack abbreviation too long");
  return list.sort();
}

export const modStarsRoute = new Hono<AppEnv>()
  .get("/archived", async (c) => {
    const rows = await c.var.db
      .select()
      .from(stars)
      .where(isNotNull(stars.archivedAt))
      .orderBy(desc(stars.archivedAt));
    return c.json(
      rows.map((s): ArchivedStar => ({ id: s.id, slug: s.slug, stage: s.stage, name: s.name, tier: s.tier, archivedAt: s.archivedAt! })),
    );
  })

  .post("/", async (c) => {
    const actor = c.var.user!;
    const body = await jsonBody(c);
    const fields: StarFields = {
      stage: text(body, "stage", { max: 100, required: true })!,
      name: text(body, "name", { max: 150, required: true })!,
      tier: tier(body),
      description: text(body, "description", { max: 5000 }),
      videoUrl: url(body, "videoUrl"),
      hacks: parseHacks(body.hacks) ?? fail(400, "A star needs at least one hack"),
    };
    const created = await c.var.db.transaction((tx) => createStar(tx, actor.id, fields));
    return c.json({ id: created.id, slug: created.slug }, 201);
  })

  .patch("/:id", async (c) => {
    const actor = c.var.user!;
    const starId = intParam(c, "id");
    const body = await jsonBody(c);
    const db = c.var.db;
    const current = await loadStarFields(db, starId);
    if (!current) fail(404, "Star not found");
    const patch: Partial<StarFields> = {};
    if ("stage" in body) patch.stage = text(body, "stage", { max: 100, required: true })!;
    if ("name" in body) patch.name = text(body, "name", { max: 150, required: true })!;
    if ("tier" in body) patch.tier = tier(body);
    if ("description" in body) patch.description = text(body, "description", { max: 5000 });
    if ("videoUrl" in body) patch.videoUrl = url(body, "videoUrl");
    if ("hacks" in body) patch.hacks = parseHacks(body.hacks);
    if ("tierLocked" in body) patch.tierLocked = bool(body, "tierLocked");
    if ("isAnchor" in body) {
      patch.isAnchor = bool(body, "isAnchor");
      // An anchor's tier is agreed on, so marking one also locks it (unmarking leaves the lock).
      if (patch.isAnchor) patch.tierLocked = true;
    }

    const { before, after, changed } = diff(current, patch);
    if (!changed) return c.json({ ok: true, changed: false });
    await db.transaction(async (tx) => {
      await applyStarFields(tx, starId, after, actor.id);
      await logAction(tx, actor.id, "star.update", { type: "star", id: starId }, before, after);
      // A new tier changes the spans of votes bracketed by this star and its clearers' skill levels.
      // The star itself stays where the mod put it until its next vote.
      if ("tier" in after) await recount(tx, { movedStarIds: [starId], skipStarIds: [starId] }, actor.id);
    });
    return c.json({ ok: true, changed: true });
  })

  /**
   * PUT { imageId | null, focusX, focusY }: the header picture of this star's level, shared by every
   * star in the same stage and hack (star page header and preview card). Logged as level_header.update
   * on the star it was set from.
   */
  .put("/:id/header", async (c) => {
    listUnchanged(c); // level headers are read fresh on every request
    const actor = c.var.user!;
    const starId = intParam(c, "id");
    const db = c.var.db;
    const level = (await starLevel(db, starId)) ?? fail(404, "Star not found");
    const p = await parsePlacement(db, await jsonBody(c));
    const current = await loadLevelHeader(db, level);
    if (current.imageId === p.imageId && current.focusX === p.focusX && current.focusY === p.focusY) return c.json({ ok: true, changed: false });
    await db.transaction(async (tx) => {
      await applyLevelHeader(tx, level, p, actor.id);
      await logAction(tx, actor.id, "level_header.update", { type: "star", id: starId }, current, { level, ...p });
    });
    return c.json({ ok: true, changed: true });
  })

  .post("/:id/archive", async (c) => {
    const actor = c.var.user!;
    const starId = intParam(c, "id");
    const db = c.var.db;
    const [s] = await db.select().from(stars).where(eq(stars.id, starId));
    if (!s) fail(404, "Star not found");
    if (s.archivedAt) fail(400, "Already archived");
    await db.transaction(async (tx) => {
      await setArchived(tx, starId, true);
      await logAction(tx, actor.id, "star.archive", { type: "star", id: starId }, { archived: false, tier: s.tier }, { archived: true });
      // Its clears stop counting toward skill levels.
      await recount(tx, { movedStarIds: [starId], skipStarIds: [starId] }, actor.id);
    });
    return c.json({ ok: true });
  })

  .post("/:id/restore", async (c) => {
    const actor = c.var.user!;
    const starId = intParam(c, "id");
    const db = c.var.db;
    const [s] = await db.select().from(stars).where(eq(stars.id, starId));
    if (!s) fail(404, "Star not found");
    if (!s.archivedAt) fail(400, "Not archived");
    await db.transaction(async (tx) => {
      await setArchived(tx, starId, false);
      await logAction(tx, actor.id, "star.restore", { type: "star", id: starId }, { archived: true }, { archived: false });
      await recount(tx, { movedStarIds: [starId] }, actor.id);
    });
    return c.json({ ok: true });
  });

/** Archives or restores a star. */
export async function setArchived(tx: Tx, starId: number, archived: boolean) {
  await tx.update(stars).set({ archivedAt: archived ? nowIso() : null }).where(eq(stars.id, starId));
  if (archived) await closeStarBounty(tx, starId);
}

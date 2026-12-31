import { GAMES, hasRole, type PackDetail, type PackSummary } from "@kaizo/shared";
import { and, count, eq, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { requireUser } from "../../auth/session";
import { gamesChanged, listUnchanged } from "../../cache";
import { packReports, players, records, starPacks, starPackStars, stars } from "../../db/schema";
import { loadPacks, parsePack, publishedPacks, savePackStars, type LoadedPack } from "../../games/packs";
import { fail, intParam, jsonBody, nowIso } from "../../http";
import { uniqueSlug } from "../../slug";
import type { Tx } from "../mod/common";

/** Slugs the site uses for its own pages. */
const RESERVED = ["new", "mine"];

const summary = ({ userId: _, notes: _n, finishers: _f, ...pack }: LoadedPack): PackSummary => pack;

/** The logged-in user, who must have a player with a clear and not be banned. */
async function packMaker(c: Context<AppEnv>) {
  const user = requireUser(c.var.user);
  const [clear] = user.playerId
    ? await c.var.db
        .select({ id: records.id })
        .from(records)
        .innerJoin(players, eq(records.playerId, players.id))
        .where(and(eq(records.playerId, user.playerId), eq(records.status, "approved"), isNull(players.bannedAt)))
        .limit(1)
    : [];
  if (!clear) fail(403, "You need at least one clear on the list to make a pack");
  return user;
}

/** A pack you may change: your own, or any for mods. */
async function editable(c: Context<AppEnv>) {
  const user = requireUser(c.var.user);
  const [pack] = await c.var.db.select().from(starPacks).where(eq(starPacks.id, intParam(c, "id")));
  const isMod = hasRole(user.role, "mod");
  if (!pack || (pack.userId !== user.id && !isMod)) fail(404, "Pack not found");
  if (!isMod) {
    await packMaker(c);
    if (pack.status === "hidden") fail(403, "A mod has hidden this pack, so it can't be changed");
  }
  return { user, pack, isMod };
}

/** How many of a pack's stars are on the list. */
async function listedStars(tx: Tx, packId: number) {
  const [row] = await tx
    .select({ n: count() })
    .from(starPackStars)
    .innerJoin(stars, eq(starPackStars.starId, stars.id))
    .where(and(eq(starPackStars.packId, packId), isNull(stars.archivedAt)));
  return row?.n ?? 0;
}

const TOO_FEW = `A published pack needs at least ${GAMES.packs.minStars} stars`;

// Pack writes never touch the list: the stored packs have the packs' last change in their key.
export const packsRoute = new Hono<AppEnv>()
  .get("/", async (c) => c.json((await publishedPacks(c)).map(summary)))

  /** Your own packs, drafts and hidden ones included. */
  .get("/mine", async (c) => {
    const user = requireUser(c.var.user);
    const packs = await loadPacks(c, eq(starPacks.userId, user.id));
    return c.json(packs.sort((a, b) => b.id - a.id).map(summary));
  })

  .get("/:slug", async (c) => {
    const slug = c.req.param("slug");
    const user = c.var.user;
    let pack = (await publishedPacks(c)).find((p) => p.slug === slug);
    // Only its author and mods can see one that isn't published.
    if (!pack && user) [pack] = await loadPacks(c, eq(starPacks.slug, slug));
    if (!pack || (pack.status !== "published" && pack.userId !== user?.id && !hasRole(user?.role, "mod"))) fail(404, "Pack not found");
    const { userId, ...rest } = pack;
    return c.json({ ...rest, mine: userId === user?.id } satisfies PackDetail);
  })

  /** Saves a new pack as a draft. */
  .post("/", async (c) => {
    listUnchanged(c);
    const user = await packMaker(c);
    const input = await parsePack(c, await jsonBody(c));
    const slug = await c.var.db.transaction(async (tx) => {
      const [own] = await tx.select({ n: count() }).from(starPacks).where(eq(starPacks.userId, user.id));
      if ((own?.n ?? 0) >= GAMES.packs.perAccount) fail(409, `You can have at most ${GAMES.packs.perAccount} packs. Delete one first.`);
      const free = await uniqueSlug(input.title, "pack", async (s) => {
        if (RESERVED.includes(s)) return true;
        return (await tx.select({ id: starPacks.id }).from(starPacks).where(eq(starPacks.slug, s))).length > 0;
      });
      const [pack] = await tx
        .insert(starPacks)
        .values({ slug: free, userId: user.id, title: input.title, description: input.description, updatedAt: nowIso() })
        .returning({ id: starPacks.id });
      await savePackStars(tx, pack!.id, input.stars);
      return free;
    });
    return c.json({ slug }, 201);
  })

  .put("/:id{[0-9]+}", async (c) => {
    listUnchanged(c);
    const { user, pack, isMod } = await editable(c);
    const input = await parsePack(c, await jsonBody(c));
    if (pack.status === "published" && input.stars.length < GAMES.packs.minStars) fail(400, TOO_FEW);
    await c.var.db.transaction(async (tx) => {
      if (pack.featuredAt && !isMod) {
        // Coins are paid for finishing it, so the set of stars is fixed. An archived one may be gone from the form.
        const before = await tx
          .select({ starId: starPackStars.starId })
          .from(starPackStars)
          .innerJoin(stars, eq(starPackStars.starId, stars.id))
          .where(and(eq(starPackStars.packId, pack.id), isNull(stars.archivedAt)));
        const ids = new Set(input.stars.map((s) => s.starId));
        if (before.length !== ids.size || before.some((b) => !ids.has(b.starId))) fail(403, "This pack is featured, so only a mod can change its stars");
      }
      await tx.update(starPacks).set({ title: input.title, description: input.description, updatedAt: nowIso() }).where(eq(starPacks.id, pack.id));
      await savePackStars(tx, pack.id, input.stars);
      if (pack.userId !== user.id) await logAction(tx, user.id, "pack.update", { type: "pack", id: pack.id }, { title: pack.title }, { title: input.title });
    });
    return c.json({ slug: pack.slug });
  })

  .post("/:id{[0-9]+}/publish", async (c) => {
    gamesChanged(c); // a bingo square
    const { user, pack } = await editable(c);
    if (pack.userId !== user.id) fail(403, "Only its author can publish a pack");
    if (pack.status !== "draft") fail(409, "This pack isn't a draft");
    if ((await listedStars(c.var.db, pack.id)) < GAMES.packs.minStars) fail(400, TOO_FEW);
    await c.var.db.update(starPacks).set({ status: "published", updatedAt: nowIso() }).where(eq(starPacks.id, pack.id));
    return c.json({ ok: true });
  })

  .delete("/:id{[0-9]+}", async (c) => {
    listUnchanged(c);
    const { user, pack } = await editable(c);
    if (pack.userId !== user.id) fail(403, "Only its author can delete a pack. You can hide it instead.");
    if (pack.featuredAt) fail(409, "This pack is featured. Ask a mod to stop featuring it first.");
    await c.var.db.delete(starPacks).where(eq(starPacks.id, pack.id));
    return c.body(null, 204);
  })

  /** Tell the mods about a pack. */
  .post("/:id{[0-9]+}/report", async (c) => {
    listUnchanged(c);
    const user = requireUser(c.var.user);
    const reason = reportReason(await jsonBody(c));
    const [pack] = await c.var.db
      .select({ id: starPacks.id })
      .from(starPacks)
      .where(and(eq(starPacks.id, intParam(c, "id")), eq(starPacks.status, "published")));
    if (!pack) fail(404, "Pack not found");
    await c.var.db
      .insert(packReports)
      .values({ packId: pack.id, userId: user.id, reason })
      .onConflictDoUpdate({ target: [packReports.packId, packReports.userId], set: { reason } });
    return c.json({ ok: true });
  });

/** A report may quote the words it's about, so it skips the word filter. */
function reportReason(body: Record<string, unknown>) {
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  if (!reason) fail(400, "Say what's wrong with it");
  return reason;
}

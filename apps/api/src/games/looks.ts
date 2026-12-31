// What players wear from the coin shop (docs/GAMES.md, item 9).
import { capItem, CAPS, GAMES, SHOP_ITEMS, type CapKey, type HeaderImage, type Looks, type LookInput, type MyShop, type ShopItem } from "@kaizo/shared";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { cached } from "../cache";
import type { Db } from "../db/client";
import { badges, images, levelHeaders, players, rewards, userLooks, users } from "../db/schema";
import { fail, nowIso } from "../http";
import { headerImage } from "../images/headers";
import { FINISH_KEY } from "./firstSteps";
import { publicText } from "./packs";
import { balance } from "./wallet";

export const shopKey = (item: ShopItem) => `shop:${item}`;

/** The earned caps of these accounts, or of everyone. */
async function earnedCaps(db: Db, userId?: number): Promise<Map<number, Set<CapKey>>> {
  const [won, paid] = await Promise.all([
    db.select({ userId: badges.userId }).from(badges).where(and(eq(badges.key, "season-1"), userId ? eq(badges.userId, userId) : undefined)),
    db
      .selectDistinct({ userId: rewards.userId, kind: rewards.kind })
      .from(rewards)
      .where(and(isNull(rewards.revokedAt), or(eq(rewards.key, FINISH_KEY), sql`${rewards.key} like 'boss:%:win'`), userId ? eq(rewards.userId, userId) : undefined)),
  ]);
  const out = new Map<number, Set<CapKey>>();
  const add = (id: number, cap: CapKey) => out.set(id, (out.get(id) ?? new Set()).add(cap));
  for (const w of won) add(w.userId, "crown");
  for (const p of paid) add(p.userId, p.kind === "boss" ? "key" : "shell");
  return out;
}

/** Everyone who wears something, by player slug. Banned players are left out. */
export function looks(c: Context<AppEnv>): Promise<Looks> {
  return cached(
    c,
    "looks",
    async () => {
      const [rows, earned] = await Promise.all([lookRows(c.var.db), earnedCaps(c.var.db)]);
      return Object.fromEntries(
        rows.flatMap(({ slug, look, imageKey, focusX, focusY }) => {
          const cap = look.cap && (capItem(look.cap) || earned.get(look.userId)?.has(look.cap)) ? look.cap : null;
          const backdrop = picture(c, look.backdropImageId, imageKey, focusX, focusY);
          return slug && (cap || look.title || backdrop) ? [[slug, { cap, title: look.title, backdrop }]] : [];
        }),
      );
    },
    "games",
  );
}

const picture = (c: Context<AppEnv>, id: number | null, key: string | null, x: number | null, y: number | null): HeaderImage | null => headerImage(c, id, key, x ?? 50, y ?? 50);

const lookRows = (db: Db, userId?: number) =>
  db
    .select({
      look: userLooks,
      slug: players.slug,
      imageKey: images.key,
      // A picture can be on several levels; any of its focal points will do.
      focusX: sql<number | null>`(select focus_x from level_headers h where h.image_id = ${userLooks.backdropImageId} limit 1)`,
      focusY: sql<number | null>`(select focus_y from level_headers h where h.image_id = ${userLooks.backdropImageId} limit 1)`,
    })
    .from(userLooks)
    .innerJoin(users, eq(userLooks.userId, users.id))
    .leftJoin(players, eq(users.playerId, players.id))
    .leftJoin(images, eq(userLooks.backdropImageId, images.id))
    .where(userId ? eq(userLooks.userId, userId) : isNull(players.bannedAt));

export async function myShop(c: Context<AppEnv>, userId: number): Promise<MyShop> {
  const db = c.var.db;
  const [coins, bought, earned, [row]] = await Promise.all([
    balance(db, userId),
    db.select({ key: rewards.key }).from(rewards).where(and(eq(rewards.userId, userId), eq(rewards.kind, "shop"), isNull(rewards.revokedAt))),
    earnedCaps(db, userId),
    lookRows(db, userId),
  ]);
  return {
    coins,
    owned: SHOP_ITEMS.filter((i) => bought.some((b) => b.key === shopKey(i))),
    earned: [...(earned.get(userId) ?? [])],
    look: { cap: row?.look.cap ?? null, title: row?.look.title ?? null, backdrop: row ? picture(c, row.look.backdropImageId, row.imageKey, row.focusX, row.focusY) : null },
    titleBlocked: row?.look.titleBlocked ?? false,
  };
}

/** Changes what an account wears, if it owns it. Taking something off always works. */
export async function wear(c: Context<AppEnv>, userId: number, body: Record<string, unknown> & LookInput) {
  const db = c.var.db;
  const mine = await myShop(c, userId);
  const change: Partial<typeof userLooks.$inferInsert> = {};
  const needs = (item: ShopItem) => mine.owned.includes(item) || fail(403, "You haven't bought that yet");
  if (body.cap !== undefined) {
    const cap = body.cap;
    if (cap !== null) {
      if (!CAPS.includes(cap)) fail(400, "No such cap");
      const item = capItem(cap);
      if (item) needs(item);
      else if (!mine.earned.includes(cap)) fail(403, "You haven't earned that yet");
    }
    change.cap = cap;
  }
  if (body.title !== undefined) {
    const title = publicText(body, "title", { max: GAMES.shop.titleLength });
    if (title !== null) {
      needs("title");
      if (mine.titleBlocked) fail(403, "A mod has stopped you from setting a title");
    }
    change.title = title;
    change.titleSetAt = title === null ? null : nowIso();
  }
  if (body.backdropImageId !== undefined) {
    const imageId = body.backdropImageId;
    if (imageId !== null) {
      needs("backdrop");
      if (!Number.isInteger(imageId)) fail(400, "Pick a picture");
      const [level] = await db.select({ level: levelHeaders.level }).from(levelHeaders).where(eq(levelHeaders.imageId, imageId)).limit(1);
      if (!level) fail(404, "That picture isn't on the site any more. Pick another.");
    }
    change.backdropImageId = imageId;
  }
  if (!Object.keys(change).length) fail(400, "Nothing to change");
  await db.insert(userLooks).values({ userId, ...change }).onConflictDoUpdate({ target: userLooks.userId, set: change });
}

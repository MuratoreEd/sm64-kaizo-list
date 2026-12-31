// Community star packs (docs/GAMES.md, item 6): reading them, checking what players write, and paying for finished ones.
import { canUse, GAMES, isFresh, packReward, type PackDetail, type PackInput } from "@kaizo/shared";
import { and, asc, count, eq, inArray, isNotNull, isNull, max, sql, type SQL } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { cached } from "../cache";
import { images, levelHeaders, players, records, rewards, starPacks, starPackStars, stars, users } from "../db/schema";
import { fail } from "../http";
import { headerImage } from "../images/headers";
import { levelKey } from "../levels";
import { text, type Tx } from "../routes/mod/common";
import { activeStars } from "../routes/stars";
import { clean } from "../slug";
import { wordsAllowed } from "../wordFilter";
import type { Owed } from "./wallet";

/** A pack with the account that made it, which never leaves the API. */
export type LoadedPack = Omit<PackDetail, "mine"> & { userId: number };

/**
 * Every published pack by a player who isn't banned, featured first, then most finished. Kept with
 * the list, since who finished what follows from the clears; the key changes when a pack does, so
 * editing one doesn't throw the list away.
 */
export async function publishedPacks(c: Context<AppEnv>): Promise<LoadedPack[]> {
  const [v] = await c.var.db.select({ n: count(), last: max(starPacks.updatedAt) }).from(starPacks);
  return cached(c, `packs:${v?.n}:${v?.last}`, async () =>
    (await loadPacks(c, eq(starPacks.status, "published"))).sort(
      (a, b) => Number(b.featured) - Number(a.featured) || b.finished - a.finished || a.title.localeCompare(b.title),
    ),
  );
}

export async function loadPacks(c: Context<AppEnv>, where: SQL): Promise<LoadedPack[]> {
  const db = c.var.db;
  const packs = await db
    .select({ pack: starPacks, account: users.displayName, player: { slug: players.slug, displayName: players.displayName } })
    .from(starPacks)
    .innerJoin(users, eq(starPacks.userId, users.id))
    .leftJoin(players, eq(users.playerId, players.id))
    .where(and(where, isNull(players.bannedAt)));
  if (!packs.length) return [];
  const [entries, list, headers] = await Promise.all([
    db
      .select()
      .from(starPackStars)
      .where(inArray(starPackStars.packId, packs.map((p) => p.pack.id)))
      .orderBy(asc(starPackStars.position)),
    activeStars(c),
    db
      .select({ level: levelHeaders.level, imageId: levelHeaders.imageId, key: images.key, focusX: levelHeaders.focusX, focusY: levelHeaders.focusY })
      .from(levelHeaders)
      .innerJoin(images, eq(levelHeaders.imageId, images.id)),
  ]);
  const starById = new Map(list.map((s) => [s.id, s]));
  const headerOf = new Map(headers.map((h) => [h.level, h]));
  const used = [...new Set(entries.map((e) => e.starId))].filter((id) => starById.has(id));
  const [clears, people] = used.length
    ? await Promise.all([
        db
          .select({ playerId: records.playerId, starId: records.starId })
          .from(records)
          .where(and(inArray(records.starId, used), eq(records.status, "approved"))),
        db.select({ id: players.id, slug: players.slug, displayName: players.displayName }).from(players).where(isNull(players.bannedAt)),
      ])
    : [[], []];
  const clearedBy = new Map<number, Set<number>>();
  for (const { playerId, starId } of clears) clearedBy.set(starId, (clearedBy.get(starId) ?? new Set()).add(playerId));

  return packs.map(({ pack, account, player }) => {
    const own = entries.filter((e) => e.packId === pack.id && starById.has(e.starId));
    const finishers = own.length ? people.filter((p) => own.every((e) => clearedBy.get(e.starId)?.has(p.id))) : [];
    const picture = own
      .map((e) => starById.get(e.starId)!)
      .sort((a, b) => b.tier - a.tier)
      .map((s) => headerOf.get(levelKey(s.stage, s.hacks.map((h) => h.id))))
      .find((h) => h);
    return {
      id: pack.id,
      userId: pack.userId,
      slug: pack.slug,
      title: pack.title,
      description: pack.description,
      status: pack.status,
      featured: pack.featuredAt !== null,
      author: { slug: player?.slug ?? null, displayName: player?.displayName ?? account },
      stars: own.map((e) => e.starId),
      notes: Object.fromEntries(own.flatMap((e) => (e.note ? [[e.starId, e.note]] : []))),
      finished: finishers.length,
      finishers: finishers.map(({ slug, displayName }) => ({ slug, displayName })).sort((a, b) => a.displayName.localeCompare(b.displayName)),
      picture: picture ? headerImage(c, picture.imageId, picture.key, picture.focusX, picture.focusY) : null,
    };
  });
}

/** Text a player wrote: one line, without invisible characters, through the word filter. */
export function publicText(body: Record<string, unknown>, key: string, opts: { max: number; required?: boolean }): string | null {
  const raw = body[key];
  const value = text({ [key]: typeof raw === "string" ? clean(raw) : raw }, key, opts);
  if (value !== null && !wordsAllowed(value)) fail(400, `That ${key} isn't allowed. Try another.`);
  return value;
}

/** A pack from a request body, with only stars that are on the list. */
export async function parsePack(c: Context<AppEnv>, body: Record<string, unknown>): Promise<PackInput> {
  const rules = GAMES.packs;
  const title = publicText(body, "title", { max: rules.titleLength, required: true })!;
  const description = publicText(body, "description", { max: rules.descriptionLength });
  if (!Array.isArray(body.stars)) fail(400, "stars must be a list");
  if (body.stars.length > rules.maxStars) fail(400, `A pack can have at most ${rules.maxStars} stars`);
  const listed = new Set((await activeStars(c)).map((s) => s.id));
  const seen = new Set<number>();
  const chosen = (body.stars as unknown[]).map((raw) => {
    const entry = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const starId = Number(entry.starId);
    if (!listed.has(starId)) fail(400, "One of the stars isn't on the list any more. Reload the page and try again.");
    if (seen.has(starId)) fail(400, "A star can only be in a pack once");
    seen.add(starId);
    return { starId, note: publicText(entry, "note", { max: rules.noteLength }) };
  });
  return { title, description, stars: chosen };
}

export async function savePackStars(tx: Tx, packId: number, chosen: PackInput["stars"]) {
  await tx.delete(starPackStars).where(eq(starPackStars.packId, packId));
  if (chosen.length) await tx.insert(starPackStars).values(chosen.map((s, i) => ({ packId, starId: s.starId, position: i, note: s.note })));
}

/**
 * What new clears earn by finishing featured packs: coins for the player, by how many of the pack's
 * stars they cleared fresh since it was featured, and some for its author. `listed` is every clear
 * the player has of a star on the list, the new ones included.
 */
export async function packRewards(
  tx: Tx,
  userId: number,
  added: { recordId: number; starId: number }[],
  listed: { recordId: number; starId: number; achievedAt: string | null }[],
  today: string,
): Promise<Owed[]> {
  const rows = await tx
    .select({ pack: { id: starPacks.id, slug: starPacks.slug, title: starPacks.title, userId: starPacks.userId, featuredAt: starPacks.featuredAt }, role: users.role, starId: starPackStars.starId })
    .from(starPacks)
    .innerJoin(starPackStars, eq(starPackStars.packId, starPacks.id))
    .innerJoin(stars, eq(starPackStars.starId, stars.id))
    .innerJoin(users, eq(starPacks.userId, users.id))
    .where(
      and(
        eq(starPacks.status, "published"),
        isNotNull(starPacks.featuredAt),
        isNull(stars.archivedAt),
        sql`${starPacks.id} in (select pack_id from star_pack_stars where star_id in (${sql.join(added.map((a) => sql`${a.starId}`), sql`, `)}))`,
      ),
    );
  if (!rows.length) return [];
  const clearOf = new Map(listed.map((r) => [r.starId, r]));
  const owed: Owed[] = [];
  const authorPay: (Owed & { packId: number })[] = [];
  for (const id of new Set(rows.map((r) => r.pack.id))) {
    const inPack = rows.filter((r) => r.pack.id === id);
    const { pack, role } = inPack[0]!;
    const clears = inPack.map((r) => clearOf.get(r.starId));
    if (clears.some((x) => !x)) continue;
    const coins = packReward(clears.filter((x) => isFresh(x!.achievedAt, today, pack.featuredAt!.slice(0, 10))).length);
    if (!coins) continue;
    const records = clears.map((x) => x!.recordId);
    const recordId = added.find((a) => records.includes(a.recordId))?.recordId;
    const note = { pack: pack.title, packSlug: pack.slug, records };
    owed.push({ userId, key: `pack:${id}`, kind: "pack", coins, recordId, note });
    if (pack.userId !== userId && canUse(role, "games"))
      authorPay.push({ packId: id, userId: pack.userId, key: `author:${id}:${userId}`, kind: "author", coins: GAMES.rewards.author.coins, recordId, note });
  }
  if (!authorPay.length) return owed;
  const paid = await tx
    .select({ userId: rewards.userId, key: rewards.key, coins: rewards.coins })
    .from(rewards)
    .where(and(inArray(rewards.userId, [...new Set(authorPay.map((a) => a.userId))]), eq(rewards.kind, "author"), isNull(rewards.revokedAt)));
  for (const { packId, ...reward } of authorPay) {
    const sofar = paid.filter((p) => p.key.startsWith(`author:${packId}:`)).reduce((sum, p) => sum + p.coins, 0);
    if (sofar + GAMES.rewards.author.coins <= GAMES.rewards.author.perPack) owed.push(reward);
  }
  return owed;
}

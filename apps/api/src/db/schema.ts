import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`);

/** A ROM hack, identified by the abbreviation the list uses (e.g. "TWDE"). */
export const hacks = sqliteTable("hacks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  abbreviation: text("abbreviation").notNull().unique(),
  name: text("name"),
  creators: text("creators"),
  url: text("url"),
  createdAt: createdAt(),
});

/**
 * One entry on the list. `position` is its rank (1 = hardest); the main list is
 * positions 1–120, and a legacy extension can use 121+ later.
 */
export const stars = sqliteTable(
  "stars",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    stage: text("stage").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    tier: real("tier"),
    description: text("description"),
    videoUrl: text("video_url"),
    /** Page this star was imported from (the old Google Site). */
    sourceUrl: text("source_url"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [index("stars_position_idx").on(t.position)],
);

/** Stars can belong to more than one hack (e.g. "BSvol1/RBP"). */
export const starHacks = sqliteTable(
  "star_hacks",
  {
    starId: integer("star_id").notNull().references(() => stars.id, { onDelete: "cascade" }),
    hackId: integer("hack_id").notNull().references(() => hacks.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.starId, t.hackId] })],
);

/**
 * One row per real human. Every record points here.
 * A player may have zero linked logins (moderator-managed) or several.
 */
export const players = sqliteTable("players", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  displayName: text("display_name").notNull(),
  country: text("country"),
  createdAt: createdAt(),
});

/** External logins (Discord, Google/YouTube, …) linked to a player. */
export const playerIdentities = sqliteTable(
  "player_identities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    playerId: integer("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: ["discord", "google"] }).notNull(),
    providerUserId: text("provider_user_id").notNull(),
    providerUsername: text("provider_username"),
    linkedAt: createdAt(),
  },
  (t) => [
    uniqueIndex("identity_provider_user_uq").on(t.provider, t.providerUserId),
    index("identity_player_idx").on(t.playerId),
  ],
);

/** Other names a player has gone by (e.g. from the old site), for matching and merging. */
export const playerAliases = sqliteTable(
  "player_aliases",
  {
    playerId: integer("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.alias] }), index("alias_idx").on(t.alias)],
);

/** A clear of a star by a player. */
export const records = sqliteTable(
  "records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    starId: integer("star_id").notNull().references(() => stars.id, { onDelete: "cascade" }),
    playerId: integer("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    videoUrl: text("video_url"),
    /** 1 = first person to clear this star. The old site has order but no dates. */
    completionOrder: integer("completion_order"),
    achievedAt: text("achieved_at"),
    status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
    verifiedBy: integer("verified_by").references(() => players.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("records_star_idx").on(t.starId, t.status),
    index("records_player_idx").on(t.playerId, t.status),
  ],
);

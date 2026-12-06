import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`);

/** A ROM hack. Stars belong to a hack. */
export const hacks = sqliteTable("hacks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  creators: text("creators"),
  url: text("url"),
  createdAt: createdAt(),
});

/** One entry on the list. `position` is its rank (1 = hardest). */
export const stars = sqliteTable(
  "stars",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    hackId: integer("hack_id").notNull().references(() => hacks.id),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    points: integer("points"),
    description: text("description"),
    videoUrl: text("video_url"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [index("stars_position_idx").on(t.position)],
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
    timeMs: integer("time_ms"),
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

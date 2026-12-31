import { sql } from "drizzle-orm";
import { type AnySQLiteColumn, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { ROLES, type BadgeKey, type BingoLevel, type BingoSquare, type CapKey, type DuelStatus, type PickResult, type EventKind, type EventSlot, type HackClearData, type NewStarProposal, type PackStatus, type RewardEntry, type RewardKind, type TierVoteInput } from "@kaizo/shared";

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
 * One entry on the list. `tier` is a step on the thirds scale (Low 1 = 1, Mid 1 = 2, High 1 = 3, Low 2 =
 * 4…; see tierLabel in packages/shared); stars in one step are ties. Votes (tier_votes) move the tier
 * unless a mod locked it. `legacy_tier` is the star's rating in the Google Sheet (decimal, e.g. 6.35),
 * set by `npm run import:legacy`; null for stars the sheet doesn't have.
 */
export const stars = sqliteTable(
  "stars",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    stage: text("stage").notNull(),
    name: text("name").notNull(),
    tier: integer("tier").notNull().default(1),
    legacyTier: real("legacy_tier"),
    /** Votes are still stored for a locked star but don't move it (anchors, mod decisions). */
    tierLocked: integer("tier_locked", { mode: "boolean" }).notNull().default(false),
    /** A well-known star that shows voters what its tier feels like. */
    isAnchor: integer("is_anchor", { mode: "boolean" }).notNull().default(false),
    description: text("description"),
    videoUrl: text("video_url"),
    /** Page this star was imported from (the old Google Site). */
    sourceUrl: text("source_url"),
    /** Set when removed from the list; archived stars keep their clears and can be restored. */
    archivedAt: text("archived_at"),
    /** Its place among the First Steps stars; null when it isn't one. Most of them are archived. */
    starterOrder: integer("starter_order"),
    /** How to reach it, for First Steps: which course, or a save file. */
    howTo: text("how_to"),
    /** Header background for the star's page, and the point (0–100 %) kept in view when it's cropped. */
    /** No longer used: headers belong to the level (level_headers). Kept so old history still reads. */
    headerImageId: integer("header_image_id").references((): AnySQLiteColumn => images.id, { onDelete: "set null" }),
    headerFocusX: integer("header_focus_x").notNull().default(50),
    headerFocusY: integer("header_focus_y").notNull().default(50),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [index("stars_tier_idx").on(t.tier)],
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
  /** Set while the player is banned: their clears are hidden everywhere and they can't submit. */
  bannedAt: text("banned_at"),
  banReason: text("ban_reason"),
  bannedBy: integer("banned_by").references((): AnySQLiteColumn => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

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
    /** The mod (user account) who approved it. */
    verifiedBy: integer("verified_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("records_star_idx").on(t.starId, t.status),
    index("records_player_idx").on(t.playerId, t.status),
  ],
);

// ---------- accounts & moderation ----------

export const PROVIDERS = ["discord", "email"] as const;

/**
 * A login account. Separate from `players`: mods may have no clears, and a player
 * from the old site may never sign up. `playerId` is set once a claim is approved.
 */
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url"),
  role: text("role", { enum: ROLES }).notNull().default("user"),
  playerId: integer("player_id")
    .unique()
    .references(() => players.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Logins attached to an account: Discord, or an email address and password. For email,
 * `providerUserId` is the address (lowercased) and `providerUsername` stays null, so mods don't see it.
 */
export const userIdentities = sqliteTable(
  "user_identities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: PROVIDERS }).notNull(),
    providerUserId: text("provider_user_id").notNull(),
    providerUsername: text("provider_username"),
    /** Email logins only: see src/auth/password.ts for the format. */
    passwordHash: text("password_hash"),
    linkedAt: createdAt(),
  },
  (t) => [
    uniqueIndex("user_identity_provider_uq").on(t.provider, t.providerUserId),
    index("user_identity_user_idx").on(t.userId),
  ],
);

/** Login sessions. Only a SHA-256 hash of the bearer token is stored. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: createdAt(),
    expiresAt: text("expires_at").notNull(),
    lastUsedAt: text("last_used_at"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/**
 * Short-lived OAuth `state` values, link tickets, and the tokens in emailed links. For the emailed
 * kinds `state` holds the token's SHA-256, so a database leak doesn't hand out working links.
 */
export const authStates = sqliteTable("auth_states", {
  state: text("state").primaryKey(),
  /**
   * "login": an OAuth round trip. "link-ticket": handed to the site to link another login.
   * "signup" / "link-email": waiting for the address to be confirmed. "reset-password": a reset link.
   */
  kind: text("kind", { enum: ["login", "link-ticket", "signup", "link-email", "reset-password"] }).notNull(),
  provider: text("provider", { enum: PROVIDERS }),
  redirect: text("redirect"),
  /** Set when linking another login to an existing account. */
  linkUserId: integer("link_user_id").references(() => users.id, { onDelete: "cascade" }),
  /** Emailed kinds: the address the link went to. */
  email: text("email"),
  /** "signup" / "link-email": JSON with the password hash (and display name for signups). */
  data: text("data"),
  createdAt: text("created_at"),
  expiresAt: text("expires_at").notNull(),
}, (t) => [index("auth_states_email_idx").on(t.email)]);

/** "I am this player" requests, approved or rejected by a mod. */
export const claimRequests = sqliteTable(
  "claim_requests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    playerId: integer("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
    note: text("note"),
    decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    decidedAt: text("decided_at"),
  },
  (t) => [index("claims_status_idx").on(t.status), index("claims_user_idx").on(t.userId)],
);

/** Every moderation action: who did what, to what, and the before/after values (JSON). */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id"),
    before: text("before"),
    after: text("after"),
    createdAt: createdAt(),
    revertedAt: text("reverted_at"),
    revertedBy: integer("reverted_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [index("audit_entity_idx").on(t.entityType, t.entityId), index("audit_created_idx").on(t.createdAt)],
);

/**
 * A clear submitted by a logged-in user, waiting for a mod. Approving it creates the `records` row.
 * Kept apart from `records` so pending clears can never show up on the list, and so someone who
 * isn't on the list yet can submit (`newPlayerName`; the player is created on approval).
 */
export const submissions = sqliteTable(
  "submissions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** The star the clear is for. Null while a new-star submission waits; set to the new star on approval. */
    starId: integer("star_id").references(() => stars.id, { onDelete: "cascade" }),
    /** A proposed new star (stage, name, suggested tier, hacks, ownClear), as JSON. Null for a plain clear. */
    newStar: text("new_star", { mode: "json" }).$type<NewStarProposal>(),
    /** Name for a brand-new player, when the account isn't linked to one yet. */
    newPlayerName: text("new_player_name"),
    /** Null only for a clear submitted without a video, explained in `noVideoReason`. */
    videoUrl: text("video_url"),
    /** Why a clear has no video (required when `videoUrl` is null). */
    noVideoReason: text("no_video_reason"),
    achievedAt: text("achieved_at"),
    note: text("note"),
    status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
    /** Shown to the submitter when rejected. */
    reason: text("reason"),
    decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: text("decided_at"),
    /** A full-hack clear: the hack, the run's video parts and a timed link per star where given. Null otherwise. */
    hackClear: text("hack_clear", { mode: "json" }).$type<HackClearData>(),
    /** The submitter's tier vote (bracket stars and picked tier), copied to tier_votes on approval. Null: no opinion. */
    vote: text("vote", { mode: "json" }).$type<TierVoteInput>(),
    /** The clear created on approval. */
    recordId: integer("record_id").references(() => records.id, { onDelete: "set null" }),
    /** The daily or weekly star this counts for, set by the server when it was submitted. */
    eventId: integer("event_id").references((): AnySQLiteColumn => starEvents.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("submissions_status_idx").on(t.status), index("submissions_user_idx").on(t.userId), index("submissions_star_idx").on(t.starId), index("submissions_event_idx").on(t.eventId)],
);

/**
 * The spot-check stars a user was last shown for a hack's full-hack form. Picked anew at random on
 * every page load, replacing the last ones, so nobody can prepare for them; a submission must link
 * the ones stored here, the ones its own page load showed.
 */
export const hackSpotChecks = sqliteTable(
  "hack_spot_checks",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    hackId: integer("hack_id").notNull().references(() => hacks.id, { onDelete: "cascade" }),
    starIds: text("star_ids", { mode: "json" }).notNull().$type<number[]>(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.hackId] })],
);

/**
 * A player's view of a star's tier: harder than `lower_star_id`, easier than `upper_star_id` (both
 * their own clears; null is an open end), and the tier they think fits. One per user and star; no row
 * means no opinion. Tiers of the bracket stars are read fresh whenever votes are counted.
 */
export const tierVotes = sqliteTable(
  "tier_votes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    starId: integer("star_id").notNull().references(() => stars.id, { onDelete: "cascade" }),
    lowerStarId: integer("lower_star_id").references(() => stars.id, { onDelete: "set null" }),
    upperStarId: integer("upper_star_id").references(() => stars.id, { onDelete: "set null" }),
    pickedTier: integer("picked_tier").notNull(),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [uniqueIndex("tier_votes_user_star_uq").on(t.userId, t.starId), index("tier_votes_star_idx").on(t.starId)],
);

/** An uploaded picture. The file itself lives in object storage (R2, or a folder locally) under `key`. */
export const images = sqliteTable("images", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(),
  contentType: text("content_type").notNull(),
  bytes: integer("bytes").notNull(),
  uploadedBy: integer("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** Site-wide header backgrounds (the list, the leaderboard), keyed by slot like "list". */
export const siteHeaders = sqliteTable("site_headers", {
  slot: text("slot").primaryKey(),
  imageId: integer("image_id").notNull().references(() => images.id, { onDelete: "cascade" }),
  focusX: integer("focus_x").notNull().default(50),
  focusY: integer("focus_y").notNull().default(50),
  updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});

/**
 * Header picture for a level (a stage in a hack), shared by every star in it: the star page header
 * and the star preview card. `level` is the stage, trimmed and lowercased, then "|", then the
 * star's hack ids sorted and comma-joined (see levelKey in src/levels.ts).
 */
export const levelHeaders = sqliteTable("level_headers", {
  level: text("level").primaryKey(),
  imageId: integer("image_id").notNull().references(() => images.id, { onDelete: "cascade" }),
  focusX: integer("focus_x").notNull().default(50),
  focusY: integer("focus_y").notNull().default(50),
  updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});

/**
 * No longer used: the background slideshow now shows the level headers (routes/backgrounds.ts).
 * Kept so old history still reads.
 */
export const backgroundSlides = sqliteTable("background_slides", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  imageId: integer("image_id").notNull().references(() => images.id, { onDelete: "cascade" }),
  focusX: integer("focus_x").notNull().default(50),
  focusY: integer("focus_y").notNull().default(50),
  caption: text("caption"),
  /** Order in the slideshow (lower first). */
  sortKey: integer("sort_key").notNull().default(0),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Stored results of expensive reads (the list, the leaderboards), so a page view reads one row
 * instead of thousands. Row `__epoch` holds a counter that every write bumps; entries made under an
 * older epoch are ignored and deleted. Games have a counter of their own, `__epoch:games`. See src/cache.ts.
 */
export const computedCache = sqliteTable("computed_cache", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  epoch: integer("epoch").notNull(),
});

// ---------- games (docs/GAMES.md) ----------

/** The daily star and the three weekly stars, picked about a week ahead (src/games/events.ts). */
export const starEvents = sqliteTable(
  "star_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind").notNull().$type<EventKind>(),
    /** easy, medium or hard for a weekly star, else empty. */
    slot: text("slot").notNull().default("").$type<EventSlot>(),
    starId: integer("star_id").notNull().references(() => stars.id, { onDelete: "cascade" }),
    /** The star's tier when it was picked, so a later vote doesn't change what it pays. */
    tier: integer("tier").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    /** The mod who chose it; null when the site picked it. */
    pickedBy: integer("picked_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("star_events_slot_uq").on(t.kind, t.slot, t.startsAt), index("star_events_starts_idx").on(t.startsAt)],
);

/**
 * Every payment of coins and season points; a balance is the sum of the rows that aren't revoked.
 * `key` says what it was for ("clear:123", "daily:2027-01-05"), so the same thing never pays twice.
 * Spending is a negative row.
 */
export const rewards = sqliteTable(
  "rewards",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    kind: text("kind").notNull().$type<RewardKind>(),
    coins: integer("coins").notNull().default(0),
    points: integer("points").notNull().default(0),
    /** The season the points count in, e.g. "2027-Q1". */
    season: text("season").notNull(),
    /** The clear it was paid for. No foreign key: a removed clear can come back with the same id, and its rewards with it. */
    recordId: integer("record_id"),
    submissionId: integer("submission_id").references(() => submissions.id, { onDelete: "set null" }),
    /** For the coin history. A finished pack also lists the clears it was paid for. */
    note: text("note", { mode: "json" }).$type<NonNullable<RewardEntry["note"]> & { records?: number[] }>(),
    /** Coins put on a bounty, given back from one, or won with it. No foreign key, like recordId. */
    bountyId: integer("bounty_id"),
    createdAt: createdAt(),
    /** Set when the clear it was paid for is removed. */
    revokedAt: text("revoked_at"),
  },
  (t) => [
    uniqueIndex("rewards_user_key_uq").on(t.userId, t.key),
    index("rewards_season_idx").on(t.season),
    index("rewards_record_idx").on(t.recordId),
    index("rewards_submission_idx").on(t.submissionId),
    index("rewards_bounty_idx").on(t.bountyId),
  ],
);

/** Badges for one-time things, like a season's top 3. Badges for collections are worked out from clears instead. */
export const badges = sqliteTable(
  "badges",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull().$type<BadgeKey>(),
    season: text("season").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key, t.season] }), index("badges_season_idx").on(t.season)],
);

/** Themed sets of stars that players make. `updated_at` changes with every edit, featuring and hiding (src/games/packs.ts). */
export const starPacks = sqliteTable(
  "star_packs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("draft").$type<PackStatus>(),
    /** Set while it's featured: only then it pays coins, and only for stars cleared since. */
    featuredAt: text("featured_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("star_packs_user_idx").on(t.userId)],
);

export const starPackStars = sqliteTable(
  "star_pack_stars",
  {
    packId: integer("pack_id").notNull().references(() => starPacks.id, { onDelete: "cascade" }),
    starId: integer("star_id").notNull().references(() => stars.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    note: text("note"),
  },
  (t) => [primaryKey({ columns: [t.packId, t.starId] }), index("star_pack_stars_star_idx").on(t.starId)],
);

/** A player telling the mods about a pack. Deleted once a mod has dealt with it. */
export const packReports = sqliteTable(
  "pack_reports",
  {
    packId: integer("pack_id").notNull().references(() => starPacks.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.packId, t.userId] })],
);

/** Guess the Tier's five clips a day. `tier` is the star's tier when it was picked, so votes don't change scores. */
export const guessRounds = sqliteTable(
  "guess_rounds",
  {
    day: text("day").notNull(),
    round: integer("round").notNull(),
    starId: integer("star_id").notNull().references(() => stars.id, { onDelete: "cascade" }),
    tier: integer("tier").notNull(),
    videoUrl: text("video_url").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.round] })],
);

/** Guesses by logged-in players: the first one for each clip. */
export const guesses = sqliteTable(
  "guesses",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    round: integer("round").notNull(),
    guess: integer("guess").notNull(),
    score: integer("score").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day, t.round] })],
);

/** How often each tier was guessed for a clip, by everyone, for the average. */
export const guessTotals = sqliteTable(
  "guess_totals",
  {
    day: text("day").notNull(),
    round: integer("round").notNull(),
    guess: integer("guess").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.round, t.guess] })],
);

/**
 * Coins waiting for whoever clears a star first. `pot` is the site's part plus what players added
 * (rewards rows of kind "stake"). Open until `closed_at`: claimed when `claimed_by` is set, refunded otherwise.
 */
export const bounties = sqliteTable(
  "bounties",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    starId: integer("star_id").notNull().references(() => stars.id, { onDelete: "cascade" }),
    /** Who started it. Players can add to the site's ones. */
    source: text("source").notNull().$type<"site" | "player">(),
    pot: integer("pot").notNull(),
    /** The star's tier when it started, which decides the season points. */
    tier: integer("tier").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    claimedBy: integer("claimed_by").references(() => users.id, { onDelete: "set null" }),
    submissionId: integer("submission_id").references(() => submissions.id, { onDelete: "set null" }),
    closedAt: text("closed_at"),
  },
  (t) => [uniqueIndex("bounties_open_uq").on(t.starId).where(sql`closed_at is null`), index("bounties_closed_idx").on(t.closedAt)],
);

/** What an account wears, bought in the coin shop or earned (src/games/looks.ts). What it owns is in `rewards`. */
export const userLooks = sqliteTable("user_looks", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  cap: text("cap").$type<CapKey>(),
  title: text("title"),
  titleSetAt: text("title_set_at"),
  /** A mod stopped them from setting titles. */
  titleBlocked: integer("title_blocked", { mode: "boolean" }).notNull().default(false),
  backdropImageId: integer("backdrop_image_id").references(() => images.id, { onDelete: "set null" }),
});

/** The monthly Bowser fight. Damage is worked out from clears (src/games/monthly.ts), not stored. */
export const bossFights = sqliteTable("boss_fights", {
  month: text("month").primaryKey(),
  hp: integer("hp").notNull(),
  defeatedAt: text("defeated_at"),
});

/** The three bingo cards of a month: 25 squares, row by row. Ticks are worked out, not stored. */
export const bingoCards = sqliteTable(
  "bingo_cards",
  {
    month: text("month").notNull(),
    level: text("level").notNull().$type<BingoLevel>(),
    squares: text("squares", { mode: "json" }).notNull().$type<BingoSquare[]>(),
  },
  (t) => [primaryKey({ columns: [t.month, t.level] })],
);

/** Two players setting each other stars (src/games/duels.ts). */
export const duels = sqliteTable(
  "duels",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    challengerId: integer("challenger_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    opponentId: integer("opponent_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("challenged").$type<DuelStatus>(),
    tierMin: integer("tier_min").notNull(),
    tierMax: integer("tier_max").notNull(),
    letters: integer("letters").notNull(),
    roundDays: integer("round_days").notNull(),
    round: integer("round").notNull().default(0),
    /** When this round's picks are due. */
    pickBy: text("pick_by"),
    /** When this round's stars have to be cleared by; null until both are picked. */
    playBy: text("play_by"),
    /** Null for a draw. */
    winnerId: integer("winner_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull(),
    endedAt: text("ended_at"),
  },
  (t) => [index("duels_challenger_idx").on(t.challengerId), index("duels_opponent_idx").on(t.opponentId), index("duels_status_idx").on(t.status)],
);

/** The star each player has to clear in a round. */
export const duelPicks = sqliteTable(
  "duel_picks",
  {
    duelId: integer("duel_id").notNull().references(() => duels.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    /** Who has to clear it. */
    forUserId: integer("for_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** Null when there was none to pick. */
    starId: integer("star_id").references(() => stars.id, { onDelete: "set null" }),
    pickedBySite: integer("picked_by_site", { mode: "boolean" }).notNull().default(false),
    result: text("result").$type<PickResult>(),
    submissionId: integer("submission_id").references(() => submissions.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.duelId, t.round, t.forUserId] })],
);

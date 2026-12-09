// API response shapes shared by apps/api and apps/web.

export type RecordStatus = "pending" | "approved" | "rejected";
export type IdentityProvider = "discord" | "google";

export interface HackSummary {
  id: number;
  abbreviation: string;
  name: string | null;
}

export interface StarSummary {
  id: number;
  slug: string;
  stage: string;
  name: string;
  position: number;
  tier: number | null;
  hacks: HackSummary[];
  clearCount: number;
  /** Points for clearing it (null for archived stars). */
  points: number | null;
}

export interface PlayerSummary {
  id: number;
  slug: string;
  displayName: string;
  country: string | null;
}

export interface RecordEntry {
  id: number;
  videoUrl: string | null;
  completionOrder: number | null;
  achievedAt: string | null;
  status: RecordStatus;
}

export interface StarDetail extends StarSummary {
  archived: boolean;
  description: string | null;
  videoUrl: string | null;
  sourceUrl: string | null;
  /** Header picture of the star's level (its stage in its hacks), if a mod set one. Shared by the level's stars. */
  headerImage: HeaderImage | null;
  /** Stars on the list in the same level, which share the header picture. */
  levelStarCount: number;
  /** Banned players' clears are left out, except for mods, who get them with `banned: true`. */
  records: (RecordEntry & { player: PlayerSummary & { banned?: boolean } })[];
}

/** A ban on a player: their clears are hidden from the site and they can't submit. */
export interface PlayerBan {
  at: string;
  reason: string | null;
  by: { id: number; displayName: string } | null;
}

/** A level (a stage in its hacks) on the mod level-headers page. Its stars share one header picture. */
export interface LevelEntry {
  level: string;
  stage: string;
  hacks: HackSummary[];
  /** The level's stars on the list, hardest first. Setting the header goes through the first one. */
  stars: Pick<StarSummary, "id" | "slug" | "name" | "position" | "tier">[];
  header: HeaderImage | null;
}

/** Mod list of banned players. */
export interface BannedPlayer extends PlayerSummary {
  ban: PlayerBan;
  /** Approved clears, hidden while banned. */
  clears: number;
}

export interface PlayerDetail extends PlayerSummary {
  /** Other names this player has gone by. */
  aliases: string[];
  /** Overall leaderboard rank and points (null with no clears). */
  rank: number | null;
  points: number;
  /** Only mods ever see a banned player's page; for everyone else it's not found. */
  ban: PlayerBan | null;
  records: (RecordEntry & { star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "position" | "tier" | "points"> })[];
}

export interface ApiError {
  error: string;
}

// ---------- accounts ----------

export type Role = "user" | "mod" | "admin";
export const ROLE_RANK: Record<Role, number> = { user: 0, mod: 1, admin: 2 };
export const hasRole = (role: Role | undefined | null, needed: Role) => !!role && ROLE_RANK[role] >= ROLE_RANK[needed];

export type ClaimStatus = "pending" | "approved" | "rejected";

export interface LinkedIdentity {
  provider: IdentityProvider;
  username: string | null;
  linkedAt: string;
}

export interface ClaimRequest {
  id: number;
  status: ClaimStatus;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  player: PlayerSummary;
}

/** GET /auth/me */
export interface Me {
  id: number;
  displayName: string;
  avatarUrl: string | null;
  role: Role;
  player: PlayerSummary | null;
  /** The linked player is banned: no submitting. */
  banned: boolean;
  identities: LinkedIdentity[];
  pendingClaim: ClaimRequest | null;
}

/** Admin user list entry. */
export interface UserSummary {
  id: number;
  displayName: string;
  avatarUrl: string | null;
  role: Role;
  player: PlayerSummary | null;
  identities: LinkedIdentity[];
  createdAt: string;
}

/** Mod view of a claim. */
export interface ClaimForReview extends ClaimRequest {
  user: Pick<UserSummary, "id" | "displayName" | "avatarUrl" | "identities">;
  /** How many approved clears the claimed player has. */
  playerClearCount: number;
  /** Another account already linked to this player, if any. */
  currentOwner: Pick<UserSummary, "id" | "displayName"> | null;
}

// ---------- mod editing ----------

export interface HackDetail {
  id: number;
  abbreviation: string;
  name: string | null;
  creators: string | null;
  url: string | null;
  starCount: number;
}

export interface ArchivedStar {
  id: number;
  slug: string;
  stage: string;
  name: string;
  tier: number | null;
  archivedAt: string;
}

export type AuditEntityType = "star" | "record" | "player" | "hack" | "user" | "claim";

export interface AuditEntry {
  id: number;
  action: string;
  entityType: string;
  entityId: number | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
  actor: { id: number; displayName: string } | null;
  /** Whether a Revert button applies (simple actions that haven't been reverted yet). */
  revertable: boolean;
  revertedAt: string | null;
  revertedBy: { id: number; displayName: string } | null;
  /** Human-friendly label for the thing changed, e.g. "Final Tragedy – 120 Coins". */
  entityLabel: string | null;
}

export interface AuditPage {
  entries: AuditEntry[];
  nextCursor: number | null;
}

export interface StarInput {
  stage: string;
  name: string;
  tier: number | null;
  hacks: string[];
  description: string | null;
  videoUrl: string | null;
}

// ---------- clear submissions ----------

export type SubmissionStatus = "pending" | "approved" | "rejected";

/** A star someone asked to have added to the list. */
export interface NewStarProposal {
  stage: string;
  name: string;
  /** The tier the submitter suggests; the mod sets the real one on approval. */
  tier: number;
  hacks: string[];
  /** The video is the submitter's own clear, added to the star when it's approved. */
  ownClear: boolean;
}

export interface Submission {
  id: number;
  status: SubmissionStatus;
  /** The star the clear is for. Null for a new star that hasn't been approved yet. */
  star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "position" | "tier"> | null;
  /** Set when this submission asks for a new star (approved ones also have `star`, the star it became). */
  newStar: NewStarProposal | null;
  /** Set when the submitter isn't on the list yet; the player is created on approval. */
  newPlayerName: string | null;
  videoUrl: string;
  achievedAt: string | null;
  note: string | null;
  /** Why it was rejected, shown to the submitter. */
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface SubmissionForReview extends Submission {
  user: Pick<UserSummary, "id" | "displayName" | "avatarUrl" | "identities">;
  /** The player the clear will go to (the submitter's linked player), or null for a new player. */
  player: PlayerSummary | null;
  decidedBy: { id: number; displayName: string } | null;
}

export interface SubmissionInput {
  /** The star the clear is for; leave out and give `newStar` to propose a new star instead. */
  starId?: number | null;
  newStar?: NewStarProposal | null;
  videoUrl: string;
  achievedAt?: string | null;
  note?: string | null;
  /** Only for accounts not linked to a player yet. */
  newPlayerName?: string | null;
}

/** What a mod can change about a proposed star when approving it. */
export interface NewStarApproval {
  stage: string;
  name: string;
  tier: number | null;
  hacks: string[];
}

// ---------- list sections ----------

/** The list is one ranking, shown in sections by position. */
export const LIST_SECTIONS = [
  { key: "main", label: "Main List", from: 1, to: 120 },
  { key: "extended", label: "Extended List", from: 121, to: 240 },
  { key: "ultra", label: "Ultra Extended List", from: 241, to: Number.POSITIVE_INFINITY },
] as const;

export type ListSection = (typeof LIST_SECTIONS)[number];

export function sectionFor(position: number): ListSection {
  return LIST_SECTIONS.find((s) => position >= s.from && position <= s.to) ?? LIST_SECTIONS[LIST_SECTIONS.length - 1]!;
}

export function sectionRange(s: ListSection): string {
  return s.to === Number.POSITIVE_INFINITY ? `#${s.from}+` : `#${s.from}–${s.to}`;
}

// ---------- points ----------

/**
 * Points come from a star's position, not its tier:
 *   points(n) = first · e^(−k · (n−1)^p)
 * a "stretched exponential" that drops fast near the top and slows down further down.
 * k and p are solved from three anchors: #1 = first, #2 = second, #refPosition = refPoints.
 * Change these numbers to reshape the curve; everyone's points update automatically.
 */
export const POINTS = { first: 500, second: 450, refPosition: 362, refPoints: 5 } as const;

const K = Math.log(POINTS.first / POINTS.second);
const P = Math.log(Math.log(POINTS.first / POINTS.refPoints) / K) / Math.log(POINTS.refPosition - 1);

/** Points for list position n (1 = hardest), before tie averaging. */
export function pointsAtPosition(n: number): number {
  return POINTS.first * Math.exp(-K * Math.pow(n - 1, P));
}

/**
 * Points for each star, given the active list in position order. Neighbouring stars with the same
 * tier share the average of their positions' points, since their order among themselves is arbitrary.
 */
export function starPoints(list: { id: number; position: number; tier: number | null }[]): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < list.length; ) {
    let j = i + 1;
    if (list[i]!.tier !== null) while (j < list.length && list[j]!.tier === list[i]!.tier) j++;
    const group = list.slice(i, j);
    const avg = group.reduce((sum, s) => sum + pointsAtPosition(s.position), 0) / group.length;
    for (const s of group) out.set(s.id, avg);
    i = j;
  }
  return out;
}

export const formatPoints = (p: number) => p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface LeaderboardEntry {
  rank: number;
  player: PlayerSummary;
  points: number;
  clears: number;
  /** Their highest-placed clear in the board's section. */
  hardest: Pick<StarSummary, "slug" | "stage" | "name" | "position">;
}

// ---------- header images ----------

/** An uploaded image placed as a header background. Focus is the point (0–100 % from left/top) kept in view when cropped. */
export interface HeaderImage {
  imageId: number;
  url: string;
  focusX: number;
  focusY: number;
}

/** What a mod sends to place (or, with imageId null, remove) a header image. */
export interface HeaderImageInput {
  imageId: number | null;
  focusX?: number;
  focusY?: number;
}

export interface UploadedImage {
  id: number;
  url: string;
}

/** Site-wide headers mods can set, besides each star's own. */
export const SITE_HEADER_SLOTS = [
  { key: "list.main", label: "Main list" },
  { key: "list.extended", label: "Extended list" },
  { key: "list.ultra", label: "Ultra Extended list" },
  { key: "leaderboard", label: "Leaderboard" },
] as const;
export type SiteHeaderSlot = (typeof SITE_HEADER_SLOTS)[number]["key"];
export type SiteHeaders = Partial<Record<SiteHeaderSlot, HeaderImage>>;

/** Image uploads: what the API accepts. The site converts pictures to WebP before uploading. */
export const IMAGE_UPLOAD = { maxBytes: 4 * 1024 * 1024, types: ["image/webp", "image/jpeg", "image/png"] } as const;

// ---------- background slideshow ----------

/** One picture in the site-wide background slideshow: a level's header picture. */
export interface BackgroundSlide {
  /** The image's id; a picture shared by several levels shows once. */
  id: number;
  image: HeaderImage;
  /** The level's stage, e.g. "Bowser's Castle". */
  caption: string;
  /** Names of the level's hacks. */
  hacks: string[];
  /** The level's hardest star on the list, to link to. */
  starSlug: string;
}

// ---------- recent activity ----------

type ActivityStar = Pick<StarSummary, "slug" | "stage" | "name" | "position" | "tier">;

/** Something that happened on the list, newest first: a clear, a new star, or a star changing tier. */
export type ActivityItem =
  | { kind: "clear"; at: string; star: ActivityStar; player: Pick<PlayerSummary, "slug" | "displayName">; first: boolean }
  | { kind: "star"; at: string; star: ActivityStar }
  | { kind: "tier"; at: string; star: ActivityStar; from: number | null; to: number | null };

// ---------- service usage (admin) ----------

/** One measured quantity against its free-tier limit. */
export interface UsageMeter {
  label: string;
  used: number;
  /** null when there is no limit to compare against (shown as a plain number). */
  limit: number | null;
  unit: "bytes" | "count";
  /** What the number covers: right now, since 00:00 UTC, or this month / billing cycle. */
  period: "now" | "day" | "month";
  note?: string;
}

/** One provider's usage, or why it couldn't be read. */
export interface UsageService {
  name: string;
  status: "ok" | "unconfigured" | "error";
  /** For "unconfigured": which secrets to set. For "error": what went wrong. */
  message?: string;
  meters: UsageMeter[];
}

export interface UsageReport {
  checkedAt: string;
  services: UsageService[];
}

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
  tier: number;
  hacks: HackSummary[];
  clearCount: number;
  /** Points for clearing it (null for archived stars). */
  points: number | null;
  /** Votes don't move a locked star's tier. */
  tierLocked: boolean;
  /** One of the well-known stars that shows what its tier feels like. */
  anchor: boolean;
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
  votes: VoteSummary;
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
  stars: Pick<StarSummary, "id" | "slug" | "name" | "tier">[];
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
  /** Hardest first. `counted` is what the clear adds to the score after the decay. */
  records: (RecordEntry & { star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier" | "points" | "clearCount" | "anchor">; counted: number })[];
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
  tier: number;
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
  tier: number;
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
  /** The tier the submitter picked in their vote; the mod sets the real one on approval. */
  tier: number;
  hacks: string[];
  /** The video is the submitter's own clear, added to the star when it's approved. */
  ownClear: boolean;
}

export interface Submission {
  id: number;
  status: SubmissionStatus;
  /** The star the clear is for. Null for a new star that hasn't been approved yet. */
  star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier"> | null;
  /** The submitter's tier vote, counted once the clear is approved. Null: no opinion. */
  vote: TierVote | null;
  /** Set when this submission asks for a new star (approved ones also have `star`, the star it became). */
  newStar: NewStarProposal | null;
  /** Set when the submitter isn't on the list yet; the player is created on approval. */
  newPlayerName: string | null;
  /** Null for a clear submitted without a video; `noVideoReason` then says why. */
  videoUrl: string | null;
  noVideoReason: string | null;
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
  /** Leave out or null for a clear with no video, and give `noVideoReason` instead (not for a new star). */
  videoUrl?: string | null;
  noVideoReason?: string | null;
  achievedAt?: string | null;
  note?: string | null;
  /** Only for accounts not linked to a player yet. */
  newPlayerName?: string | null;
  /** The tier vote. Leave out or null for "no opinion"; required for a new star. */
  vote?: TierVoteInput | null;
}

/** What a mod can change about a proposed star when approving it. */
export interface NewStarApproval {
  stage: string;
  name: string;
  tier: number;
  hacks: string[];
}

// ---------- tiers ----------

/**
 * Tiers are whole numbers from 1 (the fixed floor) up, with no top: a harder star starts a new tier.
 * Stars in one tier are ties. The list shows them most-cleared first (the best-known stars lead), then by
 * stage and name.
 */
export const MIN_TIER = 1;

export function compareStars(
  a: { tier: number; clearCount: number; stage: string; name: string },
  b: { tier: number; clearCount: number; stage: string; name: string },
): number {
  return b.tier - a.tier || b.clearCount - a.clearCount || a.stage.localeCompare(b.stage) || a.name.localeCompare(b.name);
}

/** One page of the list: whole tiers from `from` up to `to` (from ≤ to), cut only at tier boundaries. */
export interface TierPage {
  from: number;
  to: number;
  count: number;
}

export const LIST_PAGE = { target: 100, oversize: 150, rowsPerSubpage: 100 } as const;

/**
 * Groups tiers into list pages of about `target` stars. Walks the tiers from the top down, adding
 * whole tiers to the current page, and starts a new page when adding the next tier would take the
 * page further from the target than stopping would. A tier over `oversize` stars gets its own page
 * (shown in sub-pages). Pages come hardest first.
 */
export function groupPages(tierCounts: Map<number, number>, target: number = LIST_PAGE.target, oversize: number = LIST_PAGE.oversize): TierPage[] {
  const tiers = [...tierCounts.entries()].filter(([, n]) => n > 0).sort((a, b) => b[0] - a[0]);
  const pages: TierPage[] = [];
  let cur: TierPage | null = null;
  for (const [tier, n] of tiers) {
    if (n > oversize) {
      if (cur) pages.push(cur);
      pages.push({ from: tier, to: tier, count: n });
      cur = null;
      continue;
    }
    if (cur && Math.abs(cur.count + n - target) > Math.abs(cur.count - target)) {
      pages.push(cur);
      cur = null;
    }
    if (cur) {
      cur.from = tier;
      cur.count += n;
    } else cur = { from: tier, to: tier, count: n };
  }
  if (cur) pages.push(cur);
  return pages;
}

export const pageLabel = (p: Pick<TierPage, "from" | "to">) => (p.from === p.to ? `Tier ${p.from}` : `Tiers ${p.from}–${p.to}`);

// ---------- points ----------

/**
 * A star is worth base · multiplier^(tier − 1) points. A player's score adds up their clears from the
 * most valuable down, each worth `decay` times less than the one before (osu!-style), so the hardest
 * clears count most and easy clears add a little.
 */
export const POINTS = { base: 2000, multiplier: 1.25, decay: 0.92 } as const;

export const starValue = (tier: number) => Math.round(POINTS.base * POINTS.multiplier ** (tier - 1));

/** What each clear counts for in the player's score, in the order given (most valuable first). */
export const decayedValues = (sortedValues: number[]) => sortedValues.map((v, i) => v * POINTS.decay ** i);

/** A player's score from the values of the stars they've cleared, in any order. */
export function playerScore(values: number[]): number {
  return Math.round(decayedValues([...values].sort((a, b) => b - a)).reduce((sum, v) => sum + v, 0));
}

export const formatPoints = (p: number) => Math.round(p).toLocaleString("en-US");

export interface LeaderboardEntry {
  rank: number;
  player: PlayerSummary;
  points: number;
  clears: number;
  /** Their clear in the highest tier (ties: the one with fewest clears). */
  hardest: Pick<StarSummary, "slug" | "stage" | "name" | "tier">;
}

// ---------- tier votes ----------

/**
 * A vote brackets a star between two of the voter's own clears ("harder than `lower`, easier than
 * `upper`"; either end may be open) and picks a tier inside the bracket. Votes keep the bracket stars,
 * not their tiers, so they stay meaningful as the list moves.
 */
export const VOTES = {
  /** Counted votes a star needs before the consensus can move it off its current tier. */
  minVotes: 3,
  /** A vote at least this heavy (a span of 4 tiers or less) is strong; strong votes that can't both be right flag the star. */
  strongWeight: 0.5,
  /** Skill level is the average tier of this many of the voter's hardest clears. */
  skillClears: 5,
  /**
   * How far the picked tier may be from the voter's skill level before the vote counts less. Below:
   * strong players can't tell easy tiers apart. Above: everything near your limit feels brutal, so
   * stars past it get inflated. Above is stricter (difficulty doubles every 4 tiers) but still allows
   * a breakthrough clear, which always sits a few tiers over the average of your 5 hardest.
   */
  distance: {
    below: [
      { within: 8, factor: 1 },
      { within: 12, factor: 0.5 },
      { within: Number.POSITIVE_INFINITY, factor: 0.25 },
    ],
    above: [
      { within: 4, factor: 1 },
      { within: 8, factor: 0.5 },
      { within: Number.POSITIVE_INFINITY, factor: 0.25 },
    ],
  },
} as const;

/** Average tier of the hardest few clears (0 with none). */
export function skillLevel(clearTiers: number[]): number {
  const top = [...clearTiers].sort((a, b) => b - a).slice(0, VOTES.skillClears);
  return top.length ? top.reduce((s, t) => s + t, 0) / top.length : 0;
}

/** A pick far from the voter's skill level, either way, counts less (VOTES.distance). */
export function distanceFactor(voterSkill: number, pickedTier: number): number {
  const off = pickedTier - voterSkill;
  const steps = off >= 0 ? VOTES.distance.above : VOTES.distance.below;
  return steps.find((d) => Math.abs(off) <= d.within)!.factor;
}

/** Tiers a bracket covers. An open end reaches the floor or the top tier. */
export function bracketRange(lowerTier: number | null, upperTier: number | null, topTier: number): { lo: number; hi: number } {
  const a = lowerTier ?? MIN_TIER;
  const b = upperTier ?? Math.max(topTier, a);
  return { lo: Math.min(a, b), hi: Math.max(a, b) };
}

export function voteWeight(span: number, voterSkill: number, pickedTier: number): number {
  return (1 / Math.sqrt(Math.max(1, span))) * distanceFactor(voterSkill, pickedTier);
}

/** Weighted median of the picked tiers, or null with no votes. */
export function consensusTier(votes: { tier: number; weight: number }[]): number | null {
  const sorted = votes.filter((v) => v.weight > 0).sort((a, b) => a.tier - b.tier);
  const total = sorted.reduce((s, v) => s + v.weight, 0);
  if (total === 0) return null;
  let acc = 0;
  for (const v of sorted) {
    acc += v.weight;
    if (acc >= total / 2 - 1e-9) return Math.max(MIN_TIER, Math.round(v.tier));
  }
  return Math.max(MIN_TIER, Math.round(sorted[sorted.length - 1]!.tier));
}

/** What the server stores for a vote, and what the submit form and star page send. */
export interface TierVoteInput {
  /** The voter's clear this star is harder than; null for "easier than everything I've cleared"… */
  lowerStarId: number | null;
  /** …and the one it is easier than; null for "harder than everything I've cleared". Same as lower for "about the same". */
  upperStarId: number | null;
  pickedTier: number;
}

type VoteStar = Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;

export interface TierVote {
  lower: VoteStar | null;
  upper: VoteStar | null;
  pickedTier: number;
  updatedAt: string;
}

/** A star's votes as the public sees them. */
export interface VoteSummary {
  /** Votes that count (from players who have cleared it). */
  count: number;
  /** Weighted median of those votes; it only moves the star once there are `VOTES.minVotes` and the tier isn't locked. */
  consensus: number | null;
}

/** One vote as mods see it, with its weight worked out from today's tiers. */
export interface VoteForReview extends TierVote {
  user: { id: number; displayName: string };
  player: Pick<PlayerSummary, "slug" | "displayName"> | null;
  /** Bracket span in tiers, counting both ends. */
  span: number;
  lo: number;
  hi: number;
  weight: number;
  /** Whether it counts (the voter has an approved clear of the star and isn't banned). */
  counted: boolean;
  strong: boolean;
}

export interface StarVotesForReview {
  star: VoteStar & { tierLocked: boolean; anchor: boolean };
  consensus: number | null;
  /** Strong votes whose brackets don't overlap. */
  flagged: boolean;
  votes: VoteForReview[];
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
  { key: "list", label: "List" },
  { key: "leaderboard", label: "Leaderboard" },
] as const;
/**
 * List pages' headers are set per tier ("tier-12"), not per page, because the pages regroup as votes
 * move stars: a page shows the picture on its hardest tier that has one (pageHeaderSlot), else the
 * list's.
 */
export type TierHeaderSlot = `tier-${number}`;
export type SiteHeaderSlot = (typeof SITE_HEADER_SLOTS)[number]["key"] | TierHeaderSlot;
export type SiteHeaders = Partial<Record<SiteHeaderSlot, HeaderImage>>;
export const tierHeaderSlot = (tier: number): TierHeaderSlot => `tier-${tier}`;
export const isSiteHeaderSlot = (s: string): s is SiteHeaderSlot => SITE_HEADER_SLOTS.some((x) => x.key === s) || /^tier-[1-9]\d?$/.test(s);
export const siteHeaderLabel = (slot: string) =>
  SITE_HEADER_SLOTS.find((s) => s.key === slot)?.label ?? (slot.startsWith("tier-") ? `tier ${slot.slice(5)} list page` : slot);
/** The slot holding a list page's own header: the hardest tier in the page that has one. */
export function pageHeaderSlot(headers: SiteHeaders, page: Pick<TierPage, "from" | "to">): TierHeaderSlot | null {
  for (let t = page.to; t >= page.from; t--) if (headers[tierHeaderSlot(t)]) return tierHeaderSlot(t);
  return null;
}
/** A list page's tab: "t12-22" or "t7". */
export const pageTab = (p: Pick<TierPage, "from" | "to">) => (p.from === p.to ? `t${p.from}` : `t${p.from}-${p.to}`);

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

type ActivityStar = Pick<StarSummary, "slug" | "stage" | "name" | "tier">;

/** Something that happened on the list, newest first: a clear, a new star, or a star changing tier. */
export type ActivityItem =
  | { kind: "clear"; at: string; star: ActivityStar; player: Pick<PlayerSummary, "slug" | "displayName">; first: boolean }
  | { kind: "star"; at: string; star: ActivityStar }
  | { kind: "tier"; at: string; star: ActivityStar; from: number; to: number; byVotes: boolean };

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

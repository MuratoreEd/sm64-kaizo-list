// API response shapes shared by apps/api and apps/web.
import type { SubmissionEvent } from "./games";

export * from "./games";
export * from "./shop";
export * from "./boss";
export * from "./bingo";
export * from "./duels";

export type RecordStatus = "pending" | "approved" | "rejected";
export type IdentityProvider = "discord" | "email";
/** Logins that go through another site (everything but email + password). */
export type OAuthProvider = Exclude<IdentityProvider, "email">;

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
  /** A step on the thirds scale (see tierLabel): Low 1 = 1, Mid 1 = 2, High 1 = 3, Low 2 = 4… */
  tier: number;
  /** The star's rating in the Google Sheet, on its decimal scale (e.g. 6.35); null if the sheet doesn't have it. */
  legacyTier: number | null;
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
  /** One of the First Steps stars, with how to reach it. */
  starter: boolean;
  howTo: string | null;
  description: string | null;
  videoUrl: string | null;
  sourceUrl: string | null;
  /** Where to get the star's hacks, for those with a link. Hacks sharing a link are one entry. */
  downloads: { name: string; url: string }[];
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
  /** First Steps stars they've cleared, easiest first. Most aren't on the list, so they aren't in `records`. */
  starters: Pick<StarSummary, "id" | "slug" | "stage" | "name">[];
}

export interface ApiError {
  error: string;
}

// ---------- accounts ----------

/** Lowest first: each role can do everything the ones before it can. Beta testers see unfinished features (FEATURES). */
export const ROLES = ["user", "beta", "mod", "admin"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_RANK: Record<Role, number> = { user: 0, beta: 1, mod: 2, admin: 3 };
export const hasRole = (role: Role | undefined | null, needed: Role) => !!role && ROLE_RANK[role] >= ROLE_RANK[needed];

/**
 * Who each feature is open to: "everyone" includes visitors who aren't logged in, and a role means
 * that role and up. Both the API and the site check this. To release a feature, set it to "everyone"
 * (for games, see "Releasing" in docs/GAMES.md first).
 */
export const FEATURES = {
  /** The Games tab, coins, season points, badges, and the daily and weekly stars. */
  games: "beta",
} satisfies Record<string, Role | "everyone"> as Record<"games", Role | "everyone">;
export type Feature = keyof typeof FEATURES;
export const canUse = (role: Role | undefined | null, feature: Feature) => {
  const audience = FEATURES[feature];
  return audience === "everyone" || hasRole(role, audience);
};

export type ClaimStatus = "pending" | "approved" | "rejected";

export interface LinkedIdentity {
  provider: IdentityProvider;
  /** The Discord username, or for an email login the address (shown only to its owner; mods get null). */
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
  /** Stars on the list. */
  starCount: number;
  archivedStarCount: number;
}

/** What merging a hack into another did. */
export interface HackMergeResult {
  /** The kept hack. */
  abbreviation: string;
  /** Listed stars the merged hack had. */
  movedStars: number;
  /** Stars now listed twice in the kept hack ("Stage – Star"), once from each. */
  duplicates: string[];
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

/** The stored form of a full-hack clear (submissions.hack_clear). */
export interface HackClearData {
  hackId: number;
  /** The whole run: one link, or one per part when it's split into several videos. */
  videoUrls: string[];
  stars: {
    starId: number;
    /** A timed link to this star; null means it's somewhere in the full video. */
    videoUrl: string | null;
    /** One of the stars the site picked for the submitter to link, to show they really have the run. */
    spotCheck: boolean;
    /** Set on approval: whether the mod added this star's clear. */
    approved?: boolean;
  }[];
}

/** A full-hack clear: every listed star of one hack the submitter hasn't cleared yet, from one run. */
export interface HackClear {
  hack: HackSummary;
  videoUrls: string[];
  stars: {
    star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
    videoUrl: string | null;
    spotCheck: boolean;
    approved: boolean | null;
  }[];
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
  /** Set for a full-hack clear (then `star` and `newStar` are null, and `videoUrl` is its first part). */
  hackClear: HackClear | null;
  /** Set when the submitter isn't on the list yet; the player is created on approval. */
  newPlayerName: string | null;
  /** Null for a clear submitted without a video; `noVideoReason` then says why. */
  videoUrl: string | null;
  noVideoReason: string | null;
  achievedAt: string | null;
  note: string | null;
  /** Why it was rejected, shown to the submitter. */
  reason: string | null;
  /** The daily or weekly star it counts for. */
  event?: SubmissionEvent | null;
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

/** What the Full hack form needs: the hack's listed stars and which ones the submitter must link. */
export interface HackClearPlan {
  hack: HackSummary;
  stars: {
    star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
    /** open: this submission covers it. cleared / pending: already on your clears, or waiting in another submission. */
    state: "open" | "cleared" | "pending";
  }[];
  /**
   * Stars picked at random from the easier ones that you must give timed links to, besides every
   * star from HACK_LINK_TIER up. Picked anew on every load: a submission must link the latest ones.
   */
  spotCheck: number[];
}

export interface HackClearInput {
  hackId: number;
  videoUrls: string[];
  /** Timed links, required for the spot checks and stars from HACK_LINK_TIER up, optional for the rest. */
  links: { starId: number; videoUrl: string }[];
  /** The spot checks the form showed (HackClearPlan.spotCheck), to catch a page that's been re-rolled since. */
  spotCheck: number[];
  achievedAt?: string | null;
  note?: string | null;
  /** Only for accounts not linked to a player yet. */
  newPlayerName?: string | null;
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
 * Tiers are the Google Sheet's whole tiers (1, 2, … with no top), each split into thirds: low, mid and
 * high. Whole tier N covers sheet ratings N − 0.5 to N + 0.49, so its thirds are N−0.5 to N−0.17 (low),
 * N−0.17 to N+0.17 (mid) and N+0.17 to N+0.49 (high).
 *
 * A star's `tier` is one integer step on that scale: step = 3·(N − 1) + third + 1, with third 0 = low,
 * 1 = mid, 2 = high. So Low 1 = 1, Mid 1 = 2, High 1 = 3, Low 2 = 4, … Low 12 = 34. Everything that
 * counts tiers (votes, brackets, pages) counts these steps. Stars in one step are ties; the list shows
 * them most-cleared first (the best-known stars lead), then by stage and name.
 */
export const MIN_TIER = 1;
/** Steps per whole tier. */
export const TIER_STEPS = 3;
const THIRDS = ["Low", "Mid", "High"] as const;
const THIRD_MARKS = ["\u2212", "", "+"] as const;

/** The whole tier a step belongs to: 1 for Low 1 … High 1. */
export const wholeTier = (tier: number) => Math.floor((Math.max(MIN_TIER, tier) - 1) / TIER_STEPS) + 1;
/** 0 low, 1 mid, 2 high. */
export const tierThird = (tier: number) => (Math.max(MIN_TIER, tier) - 1) % TIER_STEPS;
/** "Low 6", "Mid 6", "High 6". */
/** In a full-hack clear, every star from this tier up (Mid 7) needs its own timed link. */
export const HACK_LINK_TIER = 20;
export const tierLabel = (tier: number) => `${THIRDS[tierThird(tier)]} ${wholeTier(tier)}`;
/** Compact form for numerals and tight spots: "6−", "6", "6+". */
export const tierShort = (tier: number) => `${wholeTier(tier)}${THIRD_MARKS[tierThird(tier)]}`;
/** The step for a sheet rating: 5.5–5.83 → Low 6, 5.84–6.16 → Mid 6, 6.17–6.49 → High 6. At least Low 1. */
export const tierFromRating = (rating: number) => Math.max(MIN_TIER, Math.floor(Math.round(TIER_STEPS * (rating - 0.5) * 1e6) / 1e6) + 1);
/** The middle of a step on the sheet's scale: Mid 6 → 6, Low 6 → 5.67, High 6 → 6.33. */
export const tierCenter = (tier: number) => (tier + 1) / TIER_STEPS;
/** Every step from `hi` down to `lo`, hardest first. */
export const tierRange = (lo: number, hi: number) => Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => hi - i);

export function compareStars(
  a: { tier: number; clearCount: number; stage: string; name: string },
  b: { tier: number; clearCount: number; stage: string; name: string },
): number {
  return b.tier - a.tier || b.clearCount - a.clearCount || a.stage.localeCompare(b.stage) || a.name.localeCompare(b.name);
}

/** One page of the list: tier steps from `from` up to `to` (from ≤ to), cut only at step boundaries. */
export interface TierPage {
  from: number;
  to: number;
  count: number;
}

export const LIST_PAGE = {
  /** Stars a page aims for. */
  target: 100,
  /** A whole tier with more stars than this is cut into its thirds; smaller ones stay whole. */
  splitAt: 200,
  /** A page with fewer stars than this joins its smaller neighbour. */
  minPage: 50,
  /** A page with more stars than this is shown in sub-pages of `rowsPerSubpage`. */
  oversize: 200,
  rowsPerSubpage: 100,
} as const;

/** Low, mid and high steps of whole tier `w`. */
const stepsOf = (w: number) => ({ low: TIER_STEPS * (w - 1) + 1, high: TIER_STEPS * w });

/**
 * Groups the list into pages of about `target` stars, cut at whole tiers where it can be. Each whole
 * tier is one block, unless it has more than `splitAt` stars, in which case its thirds are blocks of
 * their own. Walking the blocks from the top down, a block joins the current page unless that takes the
 * page further from the target than stopping would. Then any page under `minPage` joins whichever
 * neighbour it makes smaller. A whole-tier block spans all three of its steps even if some are empty,
 * so a page reads "T7 – T12". Pages come hardest first.
 */
export function groupPages(tierCounts: Map<number, number>, target: number = LIST_PAGE.target): TierPage[] {
  const wholes = new Map<number, number>();
  for (const [t, n] of tierCounts) if (n > 0) wholes.set(wholeTier(t), (wholes.get(wholeTier(t)) ?? 0) + n);
  const blocks: TierPage[] = [];
  for (const w of [...wholes.keys()].sort((a, b) => b - a)) {
    const { low, high } = stepsOf(w);
    if (wholes.get(w)! <= LIST_PAGE.splitAt) blocks.push({ from: low, to: high, count: wholes.get(w)! });
    else for (let t = high; t >= low; t--) if ((tierCounts.get(t) ?? 0) > 0) blocks.push({ from: t, to: t, count: tierCounts.get(t)! });
  }

  const pages: TierPage[] = [];
  for (const b of blocks) {
    const cur = pages.at(-1);
    if (cur && Math.abs(cur.count + b.count - target) <= Math.abs(cur.count - target)) {
      cur.from = b.from;
      cur.count += b.count;
    } else pages.push({ ...b });
  }

  for (let i = 0; i < pages.length && pages.length > 1; ) {
    if (pages[i]!.count >= LIST_PAGE.minPage) {
      i++;
      continue;
    }
    const above = pages[i - 1], below = pages[i + 1];
    const into = !below || (above && above.count <= below.count) ? i - 1 : i + 1;
    const a = pages[Math.min(i, into)]!, b = pages[Math.max(i, into)]!;
    pages.splice(Math.min(i, into), 2, { from: b.from, to: a.to, count: a.count + b.count });
    i = Math.max(0, Math.min(i, into));
  }
  return pages;
}

/**
 * A page's name: whole tiers it covers completely read "T7 – T12" or "T5"; an end partway through a
 * tier uses its third, "T3 – T3+", "T1− – T1", "T2+".
 */
export function pageLabel(p: Pick<TierPage, "from" | "to">): string {
  const whole = (w: number) => p.from <= stepsOf(w).low && p.to >= stepsOf(w).high;
  const from = tierThird(p.from) === 0 && whole(wholeTier(p.from)) ? `T${wholeTier(p.from)}` : `T${tierShort(p.from)}`;
  const to = tierThird(p.to) === 2 && whole(wholeTier(p.to)) ? `T${wholeTier(p.to)}` : `T${tierShort(p.to)}`;
  return from === to ? from : `${from} – ${to}`;
}

// ---------- points ----------

/**
 * A star is worth `base` points at Mid 1 and `perTier` times more for each whole tier up, measured from
 * the middle of its third (tierCenter), so each third is perTier^(1/3) ≈ 1.16× the one below. This is
 * the same curve as the half-tier scale it replaced (1.25 per half tier), so scores barely moved. A
 * player's score adds up their clears from the most valuable down, each worth `decay` times less than
 * the one before (osu!-style), so the hardest clears count most and easy clears add a little.
 */
export const POINTS = { base: 2000, perTier: 1.5625, decay: 0.95 } as const;

export const starValue = (tier: number) => Math.round(POINTS.base * POINTS.perTier ** (tierCenter(tier) - 1));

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
  /**
   * Total weight of counted votes a star needs before the consensus can move it. 1.4 is two decent
   * votes (a bracket one whole tier wide, near the voter's level, weighs 0.71), and more than any one
   * vote can weigh, so nobody moves a star alone…
   */
  minWeight: 1.4,
  /**
   * …except that a star needs no more than this much per approved clear: a star only one person has
   * cleared can't get a second vote, so one decent vote from that person is enough.
   */
  minWeightPerClear: 0.7,
  /** A bracket this many steps wide or narrower weighs fully (half a whole tier); wider ones weigh √(fullSpan / span). */
  fullSpan: 1.5,
  /** A vote at least this heavy (a span of 6 steps, two whole tiers, or less) is strong; strong votes that can't both be right flag the star. */
  strongWeight: 0.5,
  /** Skill level is the average tier of this many of the voter's hardest clears. */
  skillClears: 5,
  /**
   * How far (in steps) the picked tier may be from the voter's skill level before the vote counts
   * less. Below: strong players can't tell easy tiers apart (4 whole tiers at full weight). Above:
   * everything near your limit feels brutal, so stars past it get inflated. Above is stricter (2 whole
   * tiers; difficulty roughly doubles every 2) but still allows a breakthrough clear, which always
   * sits a little over the average of your 5 hardest.
   */
  distance: {
    below: [
      { within: 12, factor: 1 },
      { within: 18, factor: 0.5 },
      { within: Number.POSITIVE_INFINITY, factor: 0.25 },
    ],
    above: [
      { within: 6, factor: 1 },
      { within: 12, factor: 0.5 },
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
  return Math.min(1, Math.sqrt(VOTES.fullSpan / Math.max(1, span))) * distanceFactor(voterSkill, pickedTier);
}

/** Total counted weight a star needs before its votes move it (VOTES.minWeight, less for a star with one clear). */
export const weightNeeded = (clearCount: number) => Math.min(VOTES.minWeight, VOTES.minWeightPerClear * Math.max(1, clearCount));

/**
 * Weighted median of the picked tiers, or null with no votes. When the weight splits exactly in half
 * between two tiers (two equal votes, say), it's the middle of the two, rounded toward `current`, so
 * an even split doesn't move the star further than it has to.
 */
export function consensusTier(votes: { tier: number; weight: number }[], current?: number): number | null {
  const sorted = votes.filter((v) => v.weight > 0).sort((a, b) => a.tier - b.tier);
  const total = sorted.reduce((s, v) => s + v.weight, 0);
  if (total === 0) return null;
  let acc = 0;
  for (let i = 0; i < sorted.length; i++) {
    const v = sorted[i]!;
    acc += v.weight;
    if (acc < total / 2 - 1e-9) continue;
    const next = sorted[i + 1];
    if (next && Math.abs(acc - total / 2) < 1e-9 && next.tier !== v.tier) {
      const mid = (v.tier + next.tier) / 2;
      const rounded = current === undefined || Number.isInteger(mid) ? Math.round(mid) : current > mid ? Math.ceil(mid) : Math.floor(mid);
      return Math.max(MIN_TIER, rounded);
    }
    return Math.max(MIN_TIER, Math.round(v.tier));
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
  /** Their total weight. */
  weight: number;
  /** The weight the star needs before the votes move it (weightNeeded). */
  needed: number;
  /** Weighted median of those votes; it only moves the star once `weight` reaches `needed` and the tier isn't locked. */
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
  /** Total weight of the counted votes, and what the star needs before they move it. */
  weight: number;
  needed: number;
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
  SITE_HEADER_SLOTS.find((s) => s.key === slot)?.label ?? (slot.startsWith("tier-") ? `${tierLabel(Number(slot.slice(5)))} list page` : slot);
/** The slot holding a list page's own header: the hardest tier in the page that has one. */
export function pageHeaderSlot(headers: SiteHeaders, page: Pick<TierPage, "from" | "to">): TierHeaderSlot | null {
  for (let t = page.to; t >= page.from; t--) if (headers[tierHeaderSlot(t)]) return tierHeaderSlot(t);
  return null;
}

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
  | { kind: "clear"; at: string; star: ActivityStar; player: Pick<PlayerSummary, "slug" | "displayName">; first: boolean; /** Their first listed clear, after starting with First Steps. */ debut: boolean }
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

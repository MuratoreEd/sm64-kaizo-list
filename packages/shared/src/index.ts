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
  records: (RecordEntry & { player: PlayerSummary })[];
}

export interface PlayerDetail extends PlayerSummary {
  /** Other names this player has gone by. */
  aliases: string[];
  records: (RecordEntry & { star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "position" | "tier"> })[];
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

export interface Submission {
  id: number;
  status: SubmissionStatus;
  star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "position" | "tier">;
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
  starId: number;
  videoUrl: string;
  achievedAt?: string | null;
  note?: string | null;
  /** Only for accounts not linked to a player yet. */
  newPlayerName?: string | null;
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

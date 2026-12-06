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
  description: string | null;
  videoUrl: string | null;
  sourceUrl: string | null;
  records: (RecordEntry & { player: PlayerSummary })[];
}

export interface PlayerDetail extends PlayerSummary {
  records: (RecordEntry & { star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "position" | "tier"> })[];
}

export interface ApiError {
  error: string;
}

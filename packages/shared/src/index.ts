// API response shapes shared by apps/api and apps/web.

export type RecordStatus = "pending" | "approved" | "rejected";
export type IdentityProvider = "discord" | "google";

export interface HackSummary {
  id: number;
  name: string;
  creators: string | null;
  url: string | null;
}

export interface StarSummary {
  id: number;
  slug: string;
  name: string;
  position: number;
  points: number | null;
  hack: HackSummary;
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
  timeMs: number | null;
  achievedAt: string | null;
  status: RecordStatus;
}

export interface StarDetail extends StarSummary {
  description: string | null;
  videoUrl: string | null;
  records: (RecordEntry & { player: PlayerSummary })[];
}

export interface PlayerDetail extends PlayerSummary {
  records: (RecordEntry & { star: Pick<StarSummary, "id" | "slug" | "name" | "position"> })[];
}

export interface ApiError {
  error: string;
}

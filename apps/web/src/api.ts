import type { PlayerDetail, StarDetail, StarSummary } from "@kaizo/shared";

const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8787").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(res.status, body?.error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export const api = {
  stars: () => get<StarSummary[]>("/stars"),
  star: (slug: string) => get<StarDetail>(`/stars/${encodeURIComponent(slug)}`),
  player: (slug: string) => get<PlayerDetail>(`/players/${encodeURIComponent(slug)}`),
};

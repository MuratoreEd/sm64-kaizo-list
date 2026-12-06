import type {
  ClaimForReview,
  ClaimStatus,
  IdentityProvider,
  Me,
  PlayerDetail,
  PlayerSummary,
  Role,
  StarDetail,
  StarSummary,
  UserSummary,
} from "@kaizo/shared";

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8787").replace(/\/$/, "");

const TOKEN_KEY = "kaizo_token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event("kaizo-auth"));
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 401 && token) setToken(null); // expired or revoked session
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(res.status, err?.error ?? res.statusText);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const q = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const api = {
  stars: () => request<StarSummary[]>("GET", "/stars"),
  star: (slug: string) => request<StarDetail>("GET", `/stars/${encodeURIComponent(slug)}`),
  player: (slug: string) => request<PlayerDetail>("GET", `/players/${encodeURIComponent(slug)}`),
  searchPlayers: (search: string) => request<PlayerSummary[]>("GET", `/players?${q({ search })}`),

  providers: () => request<{ providers: IdentityProvider[]; devLogin: boolean }>("GET", "/auth/providers"),
  me: () => request<Me>("GET", "/auth/me"),
  updateMe: (displayName: string) => request<Me>("PATCH", "/auth/me", { displayName }),
  logout: () => request<void>("DELETE", "/auth/session"),
  linkTicket: () => request<{ ticket: string }>("POST", "/auth/link-ticket"),
  unlinkIdentity: (provider: IdentityProvider) => request<Me>("DELETE", `/auth/identities/${provider}`),

  createClaim: (playerId: number, note: string) => request<Me>("POST", "/claims", { playerId, note }),
  cancelClaim: (id: number) => request<Me>("DELETE", `/claims/${id}`),
  claims: (status: ClaimStatus) => request<ClaimForReview[]>("GET", `/claims?${q({ status })}`),
  approveClaim: (id: number) => request<{ ok: true }>("POST", `/claims/${id}/approve`),
  rejectClaim: (id: number, reason: string) => request<{ ok: true }>("POST", `/claims/${id}/reject`, { reason }),

  users: (search: string) => request<UserSummary[]>("GET", `/users?${q({ search })}`),
  updateUser: (id: number, patch: { role?: Role; playerId?: number | null }) => request<UserSummary>("PATCH", `/users/${id}`, patch),
};

/** Full-page navigation URLs for OAuth (these leave the site and come back to /auth/callback). */
export const authUrls = {
  login: (provider: IdentityProvider) => `${API_URL}/auth/${provider}/start?${q({ redirect: location.origin })}`,
  link: (provider: IdentityProvider, ticket: string) =>
    `${API_URL}/auth/${provider}/start?${q({ redirect: location.origin, ticket })}`,
  dev: (name: string, role: Role) => `${API_URL}/auth/dev?${q({ name, role, redirect: location.origin })}`,
};

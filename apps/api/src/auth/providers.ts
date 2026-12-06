import type { IdentityProvider } from "@kaizo/shared";
import type { Env } from "../env";

export interface ProviderProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

interface Provider {
  label: string;
  credentials(env: Env): { id: string; secret: string } | null;
  authorizeUrl(clientId: string, redirectUri: string, state: string): string;
  tokenUrl: string;
  profile(accessToken: string): Promise<ProviderProfile>;
}

async function getJson<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Profile request failed: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const PROVIDERS: Record<IdentityProvider, Provider> = {
  discord: {
    label: "Discord",
    credentials: (env) =>
      env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
        ? { id: env.DISCORD_CLIENT_ID, secret: env.DISCORD_CLIENT_SECRET }
        : null,
    authorizeUrl: (clientId, redirectUri, state) =>
      "https://discord.com/oauth2/authorize?" +
      new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: "identify", state, prompt: "none" }),
    tokenUrl: "https://discord.com/api/oauth2/token",
    async profile(accessToken) {
      const u = await getJson<{ id: string; username: string; global_name: string | null; avatar: string | null }>(
        "https://discord.com/api/users/@me",
        accessToken,
      );
      return {
        id: u.id,
        username: u.username,
        displayName: u.global_name || u.username,
        avatarUrl: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : null,
      };
    },
  },
  google: {
    label: "Google",
    credentials: (env) =>
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET } : null,
    authorizeUrl: (clientId, redirectUri, state) =>
      "https://accounts.google.com/o/oauth2/v2/auth?" +
      new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: "openid profile", state, prompt: "select_account" }),
    tokenUrl: "https://oauth2.googleapis.com/token",
    async profile(accessToken) {
      const u = await getJson<{ sub: string; name?: string; picture?: string }>(
        "https://openidconnect.googleapis.com/v1/userinfo",
        accessToken,
      );
      return { id: u.sub, username: u.name ?? "Google user", displayName: u.name ?? "Player", avatarUrl: u.picture ?? null };
    },
  },
};

export const isProvider = (p: string): p is IdentityProvider => p in PROVIDERS;

/** Swaps an authorization code for an access token. */
export async function exchangeCode(
  provider: Provider,
  creds: { id: string; secret: string },
  code: string,
  redirectUri: string,
): Promise<string> {
  const res = await fetch(provider.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: creds.id,
      client_secret: creds.secret,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`Token exchange failed: ${body.error ?? `HTTP ${res.status}`}`);
  return body.access_token;
}

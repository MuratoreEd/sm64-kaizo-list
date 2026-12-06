export interface Env {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN?: string;
  /** Comma-separated list of allowed browser origins (the site). */
  CORS_ORIGINS?: string;

  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Comma-separated logins that are always admin, e.g. "discord:123456789,google:1098…". */
  ADMINS?: string;
  /** "true" enables GET /auth/dev (local testing only — never set this in production). */
  ALLOW_DEV_LOGIN?: string;
  /** Public origin of this API, used for OAuth callback URLs. Defaults to the request's origin. */
  API_ORIGIN?: string;
}

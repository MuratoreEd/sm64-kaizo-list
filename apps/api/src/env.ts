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

  /** Worker: the R2 bucket that holds uploaded images (wrangler.toml [[r2_buckets]]). */
  IMAGES?: import("./images/store").R2BucketLike;
  /** Node: reach that bucket over R2's S3 API instead (the Docker/Koyeb fallback). All four needed. */
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET?: string;
  /** Node without R2: folder for uploads. Defaults to ./uploads. */
  IMAGES_DIR?: string;

  /** Identifies the deployed code (the git commit), so stored results from older code are ignored. */
  BUILD_ID?: string;
  /** Worker: per-address request limit (wrangler.toml [[ratelimits]]). */
  RATE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

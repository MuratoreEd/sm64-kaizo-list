export interface Env {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN?: string;
  /** Comma-separated list of allowed browser origins. */
  CORS_ORIGINS?: string;
}

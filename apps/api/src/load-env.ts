import type { Env } from "./env";

/** Reads `.env` if present (Node only); defaults to a local SQLite file. */
export function loadEnv(): Env {
  try {
    process.loadEnvFile(".env");
  } catch {
    // no .env file — fine
  }
  return {
    TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL || "file:local.db",
    TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN || undefined,
    CORS_ORIGINS: process.env.CORS_ORIGINS,
  };
}

import type { Env } from "./env";

const KEYS = [
  "TURSO_AUTH_TOKEN",
  "CORS_ORIGINS",
  "DISCORD_CLIENT_ID",
  "DISCORD_CLIENT_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "ADMINS",
  "ALLOW_DEV_LOGIN",
  "API_ORIGIN",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
  "IMAGES_DIR",
  "BUILD_ID",
] as const;

/** Reads `.env` if present (Node only); defaults to a local SQLite file. */
export function loadEnv(): Env {
  try {
    process.loadEnvFile(".env");
  } catch {
    // no .env file — fine
  }
  const env: Env = { TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL || "file:local.db" };
  for (const key of KEYS) env[key] = process.env[key] || undefined;
  return env;
}

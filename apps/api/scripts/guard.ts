import type { Env } from "../src/env";
import { loadEnv } from "../src/load-env";

/** The database URL set in the shell, read before loadEnv() copies `.env` into process.env. */
const shellUrl = process.env.TURSO_DATABASE_URL;

/**
 * The environment for a script, with the database it should use. `.env` names the live database, so
 * that is used only with `--live`. Without it, scripts use local.db, or a `file:` database set in the
 * shell (TURSO_DATABASE_URL=file:other.db). A remote URL set in the shell also needs `--live`.
 */
export function scriptEnv(): Env {
  const env = loadEnv();
  const remote = shellUrl && !shellUrl.startsWith("file:") ? shellUrl : env.TURSO_DATABASE_URL;
  if (process.argv.includes("--live")) {
    if (remote.startsWith("file:")) {
      console.error("--live, but no live database is set: put its URL and token in apps/api/.env.");
      process.exit(1);
    }
    console.log(`Using the LIVE database (${remote}).`);
    return { ...env, TURSO_DATABASE_URL: remote };
  }
  return { ...env, TURSO_DATABASE_URL: shellUrl?.startsWith("file:") ? shellUrl : "file:local.db", TURSO_AUTH_TOKEN: undefined };
}

/**
 * Refuses to touch a remote database unless `--yes` was passed, for scripts that replace data.
 * Local SQLite files (file:...) are always allowed.
 */
export function requireConfirmationForRemote(url: string, action: string) {
  if (url.startsWith("file:") || process.argv.includes("--yes")) return;
  console.error(
    `Refusing to ${action} ${url} without confirmation.\n` +
      `This replaces data on a remote database. Re-run with --yes if you mean it, e.g.\n` +
      `  npm run <script> -- --live --yes`,
  );
  process.exit(1);
}

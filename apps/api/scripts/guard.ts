/**
 * Refuses to touch a remote database unless `--yes` was passed.
 * Local SQLite files (file:...) are always allowed.
 */
export function requireConfirmationForRemote(url: string, action: string) {
  if (url.startsWith("file:") || process.argv.includes("--yes")) return;
  console.error(
    `Refusing to ${action} ${url} without confirmation.\n` +
      `This replaces data on a remote database. Re-run with --yes if you mean it, e.g.\n` +
      `  npm run <script> -- --yes`,
  );
  process.exit(1);
}

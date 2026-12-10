// Node entry: local dev, and the Docker/Koyeb fallback.
import { serve } from "@hono/node-server";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createApp } from "./app";
import { createDb } from "./db/client";
import { folderStore } from "./images/folder-store";
import { s3Store, type ImageStore } from "./images/store";
import { loadEnv } from "./load-env";

const env = loadEnv();
// `npm run dev` uses the local file, so working on the site doesn't spend the live database's reads.
// `npm run dev:live` (no --local-db) uses whatever .env says.
// It also keeps uploads in the local folder even when .env has R2 keys (for npm run images:pull), so
// testing an upload never writes to the live bucket.
if (process.argv.includes("--local-db")) {
  env.TURSO_DATABASE_URL = "file:local.db";
  env.TURSO_AUTH_TOKEN = undefined;
  env.R2_BUCKET = undefined;
}
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
// Keep the local file's tables up to date, so there's no separate migrate step while developing.
if (env.TURSO_DATABASE_URL.startsWith("file:")) await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
// Stored results are keyed by build; restarting (e.g. after a code change) starts fresh ones.
env.BUILD_ID ??= `node-${Date.now()}`;
const db = createDb(client);
const images: ImageStore =
  env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET
    ? s3Store({ accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET })
    : folderStore(env.IMAGES_DIR ?? "uploads");
const app = createApp(() => db, () => images);
const port = Number(process.env.PORT ?? 8787);

serve({ fetch: (req) => app.fetch(req, env), port }, (info) => {
  const store = env.R2_BUCKET ? `R2 bucket ${env.R2_BUCKET}` : `folder ${env.IMAGES_DIR ?? "uploads"}`;
  console.log(`API listening on http://localhost:${info.port} (db: ${env.TURSO_DATABASE_URL}, images: ${store})`);
});

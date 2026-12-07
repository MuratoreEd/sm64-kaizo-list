// Node entry: local dev, and the Docker/Koyeb fallback.
import { serve } from "@hono/node-server";
import { createClient } from "@libsql/client";
import { createApp } from "./app";
import { createDb } from "./db/client";
import { folderStore } from "./images/folder-store";
import { s3Store, type ImageStore } from "./images/store";
import { loadEnv } from "./load-env";

const env = loadEnv();
const db = createDb(createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN }));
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

// Node entry: local dev, and the Docker/Koyeb fallback.
import { serve } from "@hono/node-server";
import { createClient } from "@libsql/client";
import { createApp } from "./app";
import { createDb } from "./db/client";
import { loadEnv } from "./load-env";

const env = loadEnv();
const db = createDb(createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN }));
const app = createApp(() => db);
const port = Number(process.env.PORT ?? 8787);

serve({ fetch: (req) => app.fetch(req, env), port }, (info) => {
  console.log(`API listening on http://localhost:${info.port} (db: ${env.TURSO_DATABASE_URL})`);
});

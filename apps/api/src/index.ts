// Cloudflare Workers entry: the API, and the nightly job (the cron trigger in wrangler.toml).
import { createClient } from "@libsql/client/web";
import { createApp } from "./app";
import { createDb, type Db } from "./db/client";
import type { Env } from "./env";
import { nightly } from "./games/nightly";
import { missingStore, r2Store } from "./images/store";

let cached: { url: string; db: Db } | undefined;

function getDb(env: Env): Db {
  if (cached?.url !== env.TURSO_DATABASE_URL) {
    const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
    cached = { url: env.TURSO_DATABASE_URL, db: createDb(client) };
  }
  return cached.db;
}

const app = createApp(getDb, (env) => (env.IMAGES ? r2Store(env.IMAGES) : missingStore));

export default {
  fetch: app.fetch,
  scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(nightly(getDb(env)));
  },
};

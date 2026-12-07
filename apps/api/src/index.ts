// Cloudflare Workers entry.
import { createClient } from "@libsql/client/web";
import { createApp } from "./app";
import { createDb, type Db } from "./db/client";
import { missingStore, r2Store } from "./images/store";

let cached: { url: string; db: Db } | undefined;

export default createApp((env) => {
  if (cached?.url !== env.TURSO_DATABASE_URL) {
    const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
    cached = { url: env.TURSO_DATABASE_URL, db: createDb(client) };
  }
  return cached.db;
}, (env) => (env.IMAGES ? r2Store(env.IMAGES) : missingStore));

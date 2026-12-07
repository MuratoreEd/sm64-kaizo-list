// Applies pending migrations from ./drizzle. Used instead of `drizzle-kit migrate`,
// which can crash on exit on Windows (libuv UV_HANDLE_CLOSING assertion).
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { clearCache } from "../src/cache";
import { createDb } from "../src/db/client";
import { loadEnv } from "../src/load-env";

const env = loadEnv();
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });

try {
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  // A migration may change data the stored results were built from.
  await clearCache(createDb(client));
  console.log(`Migrations applied to ${env.TURSO_DATABASE_URL}`);
} finally {
  client.close();
}

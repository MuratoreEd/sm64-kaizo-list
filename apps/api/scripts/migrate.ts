// Applies pending migrations from ./drizzle. Used instead of `drizzle-kit migrate`,
// which can crash on exit on Windows (libuv UV_HANDLE_CLOSING assertion).
//
//   npm run db:migrate                 local.db
//   npm run db:migrate -- --live       the live database named in apps/api/.env (CI does this on deploy)
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { clearCache } from "../src/cache";
import { createDb } from "../src/db/client";
import { scriptEnv } from "./guard";

const env = scriptEnv();
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });

try {
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  // A migration may change data the stored results were built from.
  await clearCache(createDb(client));
  console.log(`Migrations applied to ${env.TURSO_DATABASE_URL}`);
} finally {
  client.close();
}

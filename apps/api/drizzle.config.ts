import { defineConfig } from "drizzle-kit";
import { scriptEnv } from "./scripts/guard";

// local.db: generating migrations needs no database, and nothing here should reach the live one.
const env = scriptEnv();

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "turso",
  dbCredentials: { url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN },
});

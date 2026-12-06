import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";

export const health = new Hono<AppEnv>().get("/", async (c) => {
  await c.var.db.run(sql`select 1`);
  return c.json({ ok: true });
});

import { Hono } from "hono";
import type { AppEnv } from "../app";
import { requireRole } from "../auth/session";
import { usageReport } from "../usage";

/** Everything under /admin requires the admin role. */
export const adminRoute = new Hono<AppEnv>()
  .use("*", requireRole("admin"))
  // ?refresh=1 skips the 10-minute saved copy.
  .get("/usage", async (c) => c.json(await usageReport(c.env, c.req.query("refresh") === "1")));

import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Db } from "./db/client";
import type { Env } from "./env";
import { health } from "./routes/health";
import { playersRoute } from "./routes/players";
import { starsRoute } from "./routes/stars";

export type AppEnv = { Bindings: Env; Variables: { db: Db } };

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Builds the app. `getDb` lets each runtime supply its own libSQL client. */
export function createApp(getDb: (env: Env) => Db) {
  const app = new Hono<AppEnv>();

  app.use("*", (c, next) => {
    const allowed = (c.env.CORS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return cors({
      origin: (origin) => (allowed.includes(origin) || LOCAL_ORIGIN.test(origin) ? origin : null),
    })(c, next);
  });

  app.use("*", async (c, next) => {
    c.set("db", getDb(c.env));
    await next();
  });

  app.route("/health", health);
  app.route("/stars", starsRoute);
  app.route("/players", playersRoute);

  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "Internal server error" }, 500);
  });

  return app;
}

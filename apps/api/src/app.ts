import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { sessionMiddleware, type SessionUser } from "./auth/session";
import { clearCache, clearGamesCache } from "./cache";
import type { Db } from "./db/client";
import type { Env } from "./env";
import type { ImageStore } from "./images/store";
import { imagesRoute } from "./routes/images";
import { siteHeadersRoute } from "./routes/site-headers";
import { activityRoute } from "./routes/activity";
import { backgroundsRoute } from "./routes/backgrounds";
import { isAllowedOrigin } from "./origins";
import { authRoute } from "./routes/auth";
import { claimsRoute } from "./routes/claims";
import { gamesRoute } from "./routes/games";
import { hacksRoute } from "./routes/hacks";
import { leaderboardRoute } from "./routes/leaderboard";
import { modRoute } from "./routes/mod";
import { adminRoute } from "./routes/admin";
import { health } from "./routes/health";
import { playersRoute } from "./routes/players";
import { starsRoute } from "./routes/stars";
import { submissionsRoute } from "./routes/submissions";
import { usersRoute } from "./routes/users";

export type AppEnv = {
  Bindings: Env;
  /** keepCache: set by listUnchanged() (src/cache.ts) on writes that can't change stored results; "games" by gamesChanged(). */
  Variables: { db: Db; images: ImageStore; user: SessionUser | null; keepCache?: boolean | "games" };
};

/** Builds the app. Each runtime supplies its own libSQL client and image storage. */
export function createApp(getDb: (env: Env) => Db, getImages: (env: Env) => ImageStore) {
  const app = new Hono<AppEnv>();

  app.use("*", (c, next) =>
    cors({
      origin: (origin) => (isAllowedOrigin(c.env, origin) ? origin : null),
      allowHeaders: ["Authorization", "Content-Type"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      maxAge: 600,
    })(c, next),
  );

  // Per-address request limit (Cloudflare only; see wrangler.toml), so one client can't hammer
  // the database. Generous: a page view is a handful of requests.
  app.use("*", async (c, next) => {
    const ip = c.req.header("cf-connecting-ip");
    if (c.env.RATE_LIMITER && ip && c.req.method !== "OPTIONS") {
      const { success } = await c.env.RATE_LIMITER.limit({ key: ip });
      if (!success) return c.json({ error: "Too many requests, slow down a little" }, 429, { "Retry-After": "60" });
    }
    await next();
  });

  app.use("*", async (c, next) => {
    c.set("db", getDb(c.env));
    c.set("images", getImages(c.env));
    await next();
  });

  // A write may change what the stored results show (src/cache.ts), so throw them away after it.
  // Rebuilding them reads tens of thousands of rows, so not after: a failed or refused request (it
  // changed nothing), login and logout, or a write its handler marked with listUnchanged().
  app.use("*", async (c, next) => {
    await next();
    const method = c.req.method;
    if (method === "GET" || method === "HEAD" || method === "OPTIONS" || c.req.path.startsWith("/auth")) return;
    if (c.res.status >= 400 || c.var.keepCache === true) return;
    try {
      await (c.var.keepCache === "games" ? clearGamesCache : clearCache)(c.var.db);
    } catch (err) {
      console.error("cache clear failed", err);
    }
  });
  app.use("*", sessionMiddleware);

  app.route("/health", health);
  app.route("/auth", authRoute);
  app.route("/stars", starsRoute);
  app.route("/players", playersRoute);
  app.route("/claims", claimsRoute);
  app.route("/users", usersRoute);
  app.route("/submissions", submissionsRoute);
  app.route("/hacks", hacksRoute);
  app.route("/leaderboard", leaderboardRoute);
  app.route("/mod", modRoute);
  app.route("/admin", adminRoute);
  app.route("/images", imagesRoute);
  app.route("/site-headers", siteHeadersRoute);
  app.route("/backgrounds", backgroundsRoute);
  app.route("/activity", activityRoute);
  app.route("/games", gamesRoute);

  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Internal server error" }, 500);
  });

  return app;
}

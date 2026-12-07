import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { sessionMiddleware, type SessionUser } from "./auth/session";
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
import { hacksRoute } from "./routes/hacks";
import { leaderboardRoute } from "./routes/leaderboard";
import { modRoute } from "./routes/mod";
import { health } from "./routes/health";
import { playersRoute } from "./routes/players";
import { starsRoute } from "./routes/stars";
import { submissionsRoute } from "./routes/submissions";
import { usersRoute } from "./routes/users";

export type AppEnv = { Bindings: Env; Variables: { db: Db; images: ImageStore; user: SessionUser | null } };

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

  app.use("*", async (c, next) => {
    c.set("db", getDb(c.env));
    c.set("images", getImages(c.env));
    await next();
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
  app.route("/images", imagesRoute);
  app.route("/site-headers", siteHeadersRoute);
  app.route("/backgrounds", backgroundsRoute);
  app.route("/activity", activityRoute);

  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Internal server error" }, 500);
  });

  return app;
}

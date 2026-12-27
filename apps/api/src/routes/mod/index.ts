import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { requireRole } from "../../auth/session";
import { modAuditRoute } from "./audit";
import { modGamesRoute } from "./games";
import { modHacksRoute } from "./hacks";
import { modLevelsRoute } from "./levels";
import { modImagesRoute } from "./images";
import { modSiteHeadersRoute } from "./site-headers";
import { modPlayersRoute } from "./players";
import { modRecordsRoute } from "./records";
import { modStarsRoute } from "./stars";
import { modVotesRoute } from "./votes";

/** Everything under /mod requires the mod role. */
export const modRoute = new Hono<AppEnv>()
  .use("*", requireRole("mod"))
  .route("/stars", modStarsRoute)
  .route("/", modRecordsRoute) // /mod/stars/:id/records…, /mod/records/:id
  .route("/players", modPlayersRoute)
  .route("/hacks", modHacksRoute)
  .route("/levels", modLevelsRoute)
  .route("/audit", modAuditRoute)
  .route("/images", modImagesRoute)
  .route("/site-headers", modSiteHeadersRoute)
  .route("/votes", modVotesRoute)
  .route("/games", modGamesRoute);

import { Hono } from "hono";
import type { AppEnv } from "../app";

/** Serves uploaded images. Keys are random and never reused, so files can be cached forever. */
export const imagesRoute = new Hono<AppEnv>().get("/img/:file{[0-9a-f-]{36}\\.(?:webp|jpg|png)}", async (c) => {
  const found = await c.var.images.get(`img/${c.req.param("file")}`);
  if (!found) return c.json({ error: "Image not found" }, 404);
  return c.body(found.body, 200, {
    "Content-Type": found.contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    // The site and the API are on different origins; let the site use these as backgrounds.
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
});

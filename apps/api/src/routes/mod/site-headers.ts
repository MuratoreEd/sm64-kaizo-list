import { Hono } from "hono";
import { listUnchanged } from "../../cache";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { fail, jsonBody } from "../../http";
import { parsePlacement } from "../../images/headers";
import { applySlot, isSlot, loadSlot } from "../site-headers";
import { diff } from "./common";

/** PUT /mod/site-headers/:slot { imageId | null, focusX, focusY } */
export const modSiteHeadersRoute = new Hono<AppEnv>().put("/:slot", async (c) => {
  listUnchanged(c); // site headers are read fresh on every request
  const actor = c.var.user!;
  const slot = c.req.param("slot");
  if (!isSlot(slot)) fail(404, "No such header");
  const db = c.var.db;
  const placement = await parsePlacement(db, await jsonBody(c));
  const current = await loadSlot(db, slot);
  const { changed } = diff(current, placement);
  if (!changed) return c.json({ ok: true, changed: false });
  await db.transaction(async (tx) => {
    await applySlot(tx, slot, placement, actor.id);
    await logAction(tx, actor.id, "site_header.update", { type: "site_header", id: null }, current, { slot, ...placement });
  });
  return c.json({ ok: true, changed: true });
});

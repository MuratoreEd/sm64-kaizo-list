import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { hacks } from "../../db/schema";
import { fail, intParam, jsonBody } from "../../http";
import { abbreviationTaken, deleteHack, mergeHack } from "../../hacks";
import { diff, id, text, url } from "./common";

export const modHacksRoute = new Hono<AppEnv>()
  .post("/", async (c) => {
    const body = await jsonBody(c);
    const values = {
      abbreviation: text(body, "abbreviation", { max: 30, required: true })!,
      name: text(body, "name", { max: 150 }),
      creators: text(body, "creators", { max: 300 }),
      url: url(body, "url"),
    };
    const db = c.var.db;
    if (await abbreviationTaken(db, values.abbreviation)) fail(409, `A hack with abbreviation ${values.abbreviation} already exists`);
    const [hack] = await db.insert(hacks).values(values).returning();
    await logAction(db, c.var.user!.id, "hack.create", { type: "hack", id: hack!.id }, undefined, values);
    return c.json(hack, 201);
  })

  .patch("/:id", async (c) => {
    const hackId = intParam(c, "id");
    const body = await jsonBody(c);
    const db = c.var.db;
    const [hack] = await db.select().from(hacks).where(eq(hacks.id, hackId));
    if (!hack) fail(404, "Hack not found");
    const patch: Partial<Pick<typeof hack, "abbreviation" | "name" | "creators" | "url">> = {};
    if ("abbreviation" in body) patch.abbreviation = text(body, "abbreviation", { max: 30, required: true })!;
    if ("name" in body) patch.name = text(body, "name", { max: 150 });
    if ("creators" in body) patch.creators = text(body, "creators", { max: 300 });
    if ("url" in body) patch.url = url(body, "url");
    if (patch.abbreviation && (await abbreviationTaken(db, patch.abbreviation, hackId)))
      fail(409, `Another hack is already called ${patch.abbreviation}. Merge them instead?`);
    const current = { abbreviation: hack.abbreviation, name: hack.name, creators: hack.creators, url: hack.url };
    const { before, after, changed } = diff(current, patch);
    if (!changed) return c.json(hack);
    const [updated] = await db.update(hacks).set(after).where(eq(hacks.id, hackId)).returning();
    await logAction(db, c.var.user!.id, "hack.update", { type: "hack", id: hackId }, before, after);
    return c.json(updated);
  })

  /** Remove a hack that has no listed stars. Revertable (see src/hacks.ts). */
  .delete("/:id", async (c) => {
    const hackId = intParam(c, "id");
    await c.var.db.transaction((tx) => deleteHack(tx, hackId, c.var.user!.id));
    return c.json({ ok: true });
  })

  /** Merge this hack INTO another: its stars move over, then it's deleted. Revertable (see src/hacks.ts). */
  .post("/:id/merge", async (c) => {
    const sourceId = intParam(c, "id");
    const targetId = id(await jsonBody(c), "intoHackId");
    return c.json(await c.var.db.transaction((tx) => mergeHack(tx, sourceId, targetId, c.var.user!.id)));
  });

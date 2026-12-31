import { GAMES, SHOP_ITEMS, type ShopItem } from "@kaizo/shared";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { requireUser } from "../../auth/session";
import { gamesChanged } from "../../cache";
import { myShop, shopKey, wear } from "../../games/looks";
import { monthly } from "../../games/monthly";
import { refuseBanned } from "../../games/players";
import { spend } from "../../games/wallet";
import { fail, jsonBody } from "../../http";

export const shopRoute = new Hono<AppEnv>()
  /** Your coins, what you own and what you wear. */
  .get("/me", async (c) => {
    const user = requireUser(c.var.user);
    await monthly(c);
    return c.json(await myShop(c, user.id));
  })

  .post("/buy", async (c) => {
    gamesChanged(c);
    const user = requireUser(c.var.user);
    const item = (await jsonBody(c)).item as ShopItem;
    if (!SHOP_ITEMS.includes(item)) fail(400, "The shop doesn't sell that");
    await refuseBanned(c.var.db, user);
    if ((await myShop(c, user.id)).owned.includes(item)) fail(409, "You already have that");
    if (!(await spend(c.var.db, user.id, { key: shopKey(item), kind: "shop", coins: GAMES.shop.items[item], note: { item } }))) fail(409, "You don't have enough coins");
    return c.json(await myShop(c, user.id), 201);
  })

  .put("/look", async (c) => {
    gamesChanged(c);
    const user = requireUser(c.var.user);
    await refuseBanned(c.var.db, user);
    await wear(c, user.id, await jsonBody(c));
    return c.json(await myShop(c, user.id));
  });

// The coin shop (docs/GAMES.md, item 9): what it sells, and what an account wears.
import { GAMES } from "./games";
import type { HeaderImage } from "./index";

export type ShopItem = keyof typeof GAMES.shop.items;
export const SHOP_ITEMS = Object.keys(GAMES.shop.items) as ShopItem[];

/** The first three are bought. The rest are earned: winning a season, beating Bowser, finishing First Steps. */
export const CAPS = ["wing", "metal", "vanish", "crown", "key", "shell"] as const;
export type CapKey = (typeof CAPS)[number];
export const EARNED_CAPS = ["crown", "key", "shell"] as const satisfies CapKey[];
/** The shop item that unlocks a cap; null for one that's earned. */
export const capItem = (cap: CapKey): ShopItem | null => (`cap-${cap}` in GAMES.shop.items ? (`cap-${cap}` as ShopItem) : null);

/** What a player shows. */
export interface PlayerLook {
  cap: CapKey | null;
  /** The line they wrote, under their name on their player page. */
  title: string | null;
  /** The level picture behind their player page's header. */
  backdrop: HeaderImage | null;
}
/** GET /games/looks: everyone who shows something, by player slug. */
export type Looks = Record<string, PlayerLook>;

/** GET /games/shop/me */
export interface MyShop {
  coins: number;
  owned: ShopItem[];
  earned: CapKey[];
  look: PlayerLook;
  /** A mod stopped them from setting titles. */
  titleBlocked: boolean;
}
/** PUT /games/shop/look: only what changes. */
export interface LookInput {
  cap?: CapKey | null;
  title?: string | null;
  backdropImageId?: number | null;
}
/** GET /mod/games/titles, newest first. */
export interface TitleForReview {
  userId: number;
  name: string;
  slug: string | null;
  title: string | null;
  setAt: string | null;
  blocked: boolean;
}
export type TitleAction = "remove" | "block" | "unblock";

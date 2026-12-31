// The Bowser fight (docs/GAMES.md, item 11): how hard a clear hits, and what counts.
import { GAMES } from "./games";
import type { PlayerSummary, StarSummary } from "./index";

/** Damage of a clear for someone at `level` (skillLevel before it, in tier steps; 0 without clears). */
export function bossDamage(starTier: number, level: number): number {
  const { damage, minDamage, maxDamage } = GAMES.boss;
  if (level <= 0) return damage;
  return Math.round(Math.min(maxDamage, Math.max(minDamage, damage * 2 ** ((starTier - level) / 6))));
}

export interface Hit {
  userId: number;
  /** Hits with the same one landed together, as in a full-hack submission. */
  group: string;
  at: string;
  damage: number;
}

/**
 * The hits that count, oldest first, with the damage they did: only the best few of each group, and
 * less or nothing once a player has done their share.
 */
export function countHits<H extends Hit>(hits: H[], hp: number): H[] {
  const { hitsPerSubmission, playerShare } = GAMES.boss;
  const best = new Map<string, H[]>();
  for (const h of hits) best.set(h.group, [...(best.get(h.group) ?? []), h].sort((a, b) => b.damage - a.damage).slice(0, hitsPerSubmission));
  const done = new Map<number, number>();
  return [...best.values()]
    .flat()
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((h) => {
      const before = done.get(h.userId) ?? 0;
      const damage = Math.min(h.damage, Math.max(0, Math.floor(hp * playerShare) - before));
      done.set(h.userId, before + damage);
      return { ...h, damage };
    });
}

/** A month's health, from the damage done in the months before it, newest first. */
export function bossHp(damageBefore: number[]): number {
  const { firstHp, minHp, growth, averageMonths } = GAMES.boss;
  const recent = damageBefore.slice(0, averageMonths);
  if (!recent.length) return firstHp;
  const average = recent.reduce((sum, d) => sum + d, 0) / recent.length;
  return Math.max(minHp, Math.round((growth * average) / 10) * 10);
}

export interface BossFight {
  month: string;
  hp: number;
  damage: number;
  /** How many players have hit him. */
  players: number;
  defeatedAt: string | null;
}
/** GET /games/boss */
export interface BossBoard extends BossFight {
  /** The first day after the month. */
  until: string;
  /** Newest first. Damage is 0 for a player who has already done their share. */
  hits: {
    player: Pick<PlayerSummary, "slug" | "displayName">;
    star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
    damage: number;
    at: string;
    repeat: boolean;
  }[];
  /** Newest first. */
  past: BossFight[];
}

// Duels (docs/GAMES.md, item 13): who has lost, and which stars can be picked.
import { GAMES, wholeTierSteps } from "./games";
import { skillLevel, wholeTier, type PlayerSummary, type StarSummary } from "./index";

export type DuelStatus = "challenged" | "active" | "done" | "declined" | "expired";
/** "pass": there was no star to pick, or it left the list. */
export type PickResult = "hit" | "miss" | "pass";

/** The letters someone has taken: "KA" for two. */
export const duelWord = (misses: number, letters: number) => GAMES.duels.word.slice(0, Math.min(misses, letters));

/** Who has lost after a round, from both players' misses. Nobody while they're level: they play one more. */
export function duelLoser(challenger: number, opponent: number, letters: number): "challenger" | "opponent" | null {
  if (Math.max(challenger, opponent) < letters || challenger === opponent) return null;
  return challenger > opponent ? "challenger" : "opponent";
}

/** The stars one player can set the other: cleared by one, not by the other, in range and not used yet. */
export function duelOptions<S extends Pick<StarSummary, "id" | "tier">>(mine: S[], theirs: ReadonlySet<number>, range: { from: number; to: number }, used: ReadonlySet<number> = new Set()): S[] {
  return mine.filter((s) => s.tier >= range.from && s.tier <= range.to && !theirs.has(s.id) && !used.has(s.id));
}

/**
 * The range suggested for two players, as tier steps: a tier either side of the one with the lower
 * level, and wider (easier tiers first) while one of them has too few stars to pick from.
 */
export function duelRange(a: Pick<StarSummary, "id" | "tier">[], b: Pick<StarSummary, "id" | "tier">[]): { from: number; to: number } {
  const [aIds, bIds] = [new Set(a.map((s) => s.id)), new Set(b.map((s) => s.id))];
  const level = wholeTier(Math.round(Math.min(skillLevel(a.map((s) => s.tier)), skillLevel(b.map((s) => s.tier)))));
  const hardest = Math.max(level + 1, ...[...a, ...b].map((s) => wholeTier(s.tier)));
  const start: [number, number] = [Math.max(1, level - 1), level + 1];
  const enough = (range: { from: number; to: number }) =>
    Math.min(duelOptions(a, bIds, range).length, duelOptions(b, aIds, range).length) >= GAMES.duels.letters[0];
  for (let [from, to] = start; to <= hardest; from > 1 ? from-- : to++) if (enough(wholeTierSteps([from, to]))) return wholeTierSteps([from, to]);
  return wholeTierSteps(start);
}

type StarRef = Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
export interface DuelPlayer extends Pick<PlayerSummary, "slug" | "displayName"> {
  misses: number;
}
export interface DuelSummary {
  id: number;
  status: DuelStatus;
  challenger: DuelPlayer;
  opponent: DuelPlayer;
  tierMin: number;
  tierMax: number;
  letters: number;
  roundDays: number;
  round: number;
  /** While active: when picks are due, or, once both are in, when the stars have to be cleared by. */
  pickBy: string | null;
  playBy: string | null;
  winner: "challenger" | "opponent" | null;
  createdAt: string;
  /** What you have to do: answer the challenge, pick a star, or clear yours. */
  turn: "answer" | "pick" | "play" | null;
}
export interface DuelRound {
  round: number;
  /** The star each player had to clear. Null while the picks are secret, and for a pass. */
  challenger: DuelStar | null;
  opponent: DuelStar | null;
}
export interface DuelStar {
  star: StarRef | null;
  pickedBySite: boolean;
  /** Null while it's still being played. */
  result: PickResult | null;
  /** A clear of it waits for a mod. */
  waiting: boolean;
}
/** GET /games/duels/:id */
export interface DuelDetail extends DuelSummary {
  /** Newest first. */
  rounds: DuelRound[];
  /** Who you are in it, if anyone. */
  you: "challenger" | "opponent" | null;
  /** Star ids you can pick from, when it's your turn to pick. */
  options: number[];
}
/** GET /games/duels */
export interface DuelList {
  /** Running ones and challenges, yours only. */
  mine: DuelSummary[];
  /** Everyone's running and finished ones, newest first. */
  recent: DuelSummary[];
}
export type DuelAction = "accept" | "decline" | "cancel" | "give-up";
/** POST /games/duels */
export interface DuelInput {
  /** The opponent's player slug. */
  opponent: string;
  tierMin: number;
  tierMax: number;
  letters: number;
  roundDays: number;
}

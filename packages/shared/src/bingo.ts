// Monthly bingo (docs/GAMES.md, item 12): what the squares are, which clears tick them, and making a card.
import { firstLetter, GAMES, inWholeTiers, starLetters, wholeTierSteps, ALPHABET } from "./games";
import { tierLabel, type PlayerSummary, type StarSummary } from "./index";

export type BingoLevel = keyof typeof GAMES.bingo.levels;
export const BINGO_LEVELS = Object.keys(GAMES.bingo.levels) as BingoLevel[];
export const isBingoLevel = (s: string): s is BingoLevel => (BINGO_LEVELS as string[]).includes(s);

/** Squares a single clear ticks, decided by the star alone. */
const STAR_TYPES = ["oneClear", "popular", "anchor", "reds", "coins100", "secrets", "bowser", "soloHack", "letter", "tier"] as const;
/** Squares a single clear ticks, decided by what the player had cleared before. */
const OWN_TYPES = ["newHack", "newLetter", "newStep", "hardest"] as const;
type StarType = (typeof STAR_TYPES)[number] | (typeof OWN_TYPES)[number];
type NoClearType = "guessScore" | "guessDays" | "guessPerfect" | "stake" | "publish";
export type BingoType = "free" | StarType | "sameHack" | "oneDay" | "clears" | "votes" | "pack" | "daily" | "weekly" | "boss" | NoClearType;

/** `n` is a count, a score or a tier step, depending on the type. */
export interface BingoSquare {
  type: BingoType;
  n?: number;
  letter?: string;
}

export const BINGO_CENTRE = 12;
/** Clears a star needs to be a well-known one. */
const POPULAR = 20;

const isStarSquare = (s: BingoSquare): s is BingoSquare & { type: StarType } => [...STAR_TYPES, ...OWN_TYPES].includes(s.type as StarType);

/** A few words for the square itself. */
export function squareLabel(s: BingoSquare): string {
  switch (s.type) {
    case "free": return "Free";
    case "oneClear": return "Only one clear";
    case "popular": return `${POPULAR}+ clears`;
    case "anchor": return "Anchor star";
    case "reds": return "Red coins";
    case "coins100": return "100 coins";
    case "secrets": return "Secrets";
    case "bowser": return "Bowser level";
    case "soloHack": return "Its hack’s only star";
    case "letter": return `Starts with ${s.letter}`;
    case "tier": return tierLabel(s.n!);
    case "newHack": return "New hack";
    case "newLetter": return "New letter";
    case "newStep": return "New step";
    case "hardest": return "Your hardest yet";
    case "sameHack": return `${s.n} from one hack`;
    case "oneDay": return `${s.n} in one day`;
    case "clears": return `${s.n} clears`;
    case "votes": return `Vote on ${s.n} tiers`;
    case "pack": return "Finish a pack";
    case "daily": return "Daily star";
    case "weekly": return "Weekly star";
    case "boss": return "Hit Bowser";
    case "guessScore": return `Guess ${s.n}+`;
    case "guessDays": return `Guess ${s.n} days`;
    case "guessPerfect": return "Perfect guess";
    case "stake": return "Add to a bounty";
    case "publish": return "Publish a pack";
  }
}

/** What to do for it, in a sentence. */
export function squareText(s: BingoSquare): string {
  switch (s.type) {
    case "free": return "Everyone gets this one.";
    case "oneClear": return "Clear a star that only one other player has cleared.";
    case "popular": return `Clear a star with ${POPULAR} or more clears.`;
    case "anchor": return "Clear an anchor star, one of those that show what their tier feels like.";
    case "reds": return "Clear a red coins star.";
    case "coins100": return "Clear a star for 100 coins or more.";
    case "secrets": return "Clear a secrets star.";
    case "bowser": return "Clear a star in a Bowser level.";
    case "soloHack": return "Clear a star that’s the only one of its hack on the list.";
    case "letter": return `Clear a star whose own name or level name starts with ${s.letter}.`;
    case "tier": return `Clear a ${tierLabel(s.n!)} star.`;
    case "newHack": return "Clear a star from a hack you had no clears in.";
    case "newLetter": return "Clear a star that fills a new letter of your alphabet.";
    case "newStep": return "Clear a star that lights a new step of your stairs.";
    case "hardest": return "Clear a star harder than any you’ve cleared.";
    case "sameHack": return `Clear ${s.n} stars from the same hack.`;
    case "oneDay": return `Clear ${s.n} stars on the same day.`;
    case "clears": return `Clear ${s.n} stars.`;
    case "votes": return `Vote on the tiers of ${s.n} stars you’ve cleared.`;
    case "pack": return "Finish a star pack, any one.";
    case "daily": return "Clear a daily star on its day.";
    case "weekly": return "Clear a weekly star in its week.";
    case "boss": return "Hit Bowser. Any dated clear does it.";
    case "guessScore": return `Score ${s.n} or more in a day of Guess the Tier.`;
    case "guessDays": return `Finish Guess the Tier on ${s.n} days.`;
    case "guessPerfect": return "Guess a clip’s tier exactly in Guess the Tier.";
    case "stake": return "Put coins on a bounty.";
    case "publish": return "Make a star pack and publish it.";
  }
}

export type BingoStar = Pick<StarSummary, "id" | "stage" | "name" | "tier" | "anchor" | "clearCount"> & { hacks: { id: number }[] };

/** Hacks with a single star on the list. */
export function soloHacks(list: { hacks: { id: number }[] }[]): Set<number> {
  const n = new Map<number, number>();
  for (const s of list) for (const h of s.hacks) n.set(h.id, (n.get(h.id) ?? 0) + 1);
  return new Set([...n].filter(([, count]) => count === 1).map(([id]) => id));
}

/**
 * Whether clearing `star` ticks a square about a single star; null for any other square.
 * `star.clearCount` is how many had cleared it before, and `earlier` what the player had cleared.
 */
export function starFits(square: BingoSquare, star: BingoStar, solo: ReadonlySet<number>, earlier: BingoStar[]): boolean | null {
  if (!isStarSquare(square)) return null;
  switch (square.type) {
    case "oneClear": return star.clearCount === 1;
    case "popular": return star.clearCount >= POPULAR;
    case "anchor": return star.anchor;
    // "Red Coins" and "These Reds", but not "Dark Red Flare".
    case "reds": return /\breds\b|red coins?\b/i.test(star.name);
    // Many hacks have more than 100: "120 Coins", "130 Coins".
    case "coins100": return /\b1\d\d coins?\b/i.test(star.name);
    case "secrets": return /\bsecrets\b/i.test(star.name);
    case "bowser": return /\bbowser/i.test(star.stage);
    case "soloHack": return star.hacks.some((h) => solo.has(h.id));
    case "letter": return starLetters(star).includes(square.letter!);
    case "tier": return star.tier === square.n;
    case "newHack": return star.hacks.some((h) => !earlier.some((e) => e.hacks.some((x) => x.id === h.id)));
    case "newLetter": {
      const had = new Set(earlier.flatMap((e) => [firstLetter(e.name), firstLetter(e.stage)]));
      return starLetters(star).some((l) => !had.has(l));
    }
    case "newStep": return !earlier.some((e) => e.tier === star.tier);
    case "hardest": return earlier.every((e) => star.tier > e.tier);
  }
}

/** What a player did in a month. */
export interface BingoActivity {
  /** Every clear they have of a listed star, oldest first. `counts`: it was made in this month. */
  clears: { star: BingoStar; day: string | null; counts: boolean }[];
  /** Their finished days of Guess the Tier: the scores of the clips. */
  guessDays: number[][];
  votes: number;
  stakes: number;
  published: number;
  /** These three name the clears behind them, by star id, or are null when not done. */
  /** A pack they finished with a clear of this month. */
  pack: number[] | null;
  daily: number[] | null;
  weekly: number[] | null;
}

/** The ticked squares of a card, each with the ids of the stars that did it: none for a square that needs no clear. */
export function bingoTicks(level: BingoLevel, squares: BingoSquare[], a: BingoActivity, solo: ReadonlySet<number>): Map<number, number[]> {
  const range = GAMES.bingo.levels[level];
  const inMonth = a.clears.flatMap((x, i) => (x.counts ? [{ ...x, earlier: a.clears.slice(0, i).map((e) => e.star) }] : []));
  const mine = inMonth.filter((x) => inWholeTiers(x.star.tier, range));
  /** The first `n` clears that share a key, if any do. */
  const together = (n: number, keysOf: (x: (typeof mine)[number]) => (string | number | null)[]): number[] | null => {
    const groups = new Map<string | number, number[]>();
    for (const x of mine)
      for (const k of keysOf(x)) {
        if (k === null) continue;
        const group = [...(groups.get(k) ?? []), x.star.id];
        if (group.length === n) return group;
        groups.set(k, group);
      }
    return null;
  };
  const byStars = (s: BingoSquare): number[] | null => {
    switch (s.type) {
      case "sameHack": return together(s.n!, (x) => x.star.hacks.map((h) => h.id));
      case "oneDay": return together(s.n!, (x) => [x.day]);
      case "clears": return together(s.n!, () => ["any"]);
      case "pack": return a.pack;
      case "daily": return a.daily;
      case "weekly": return a.weekly;
      case "boss": return inMonth.length ? [inMonth[0]!.star.id] : (a.daily ?? a.weekly);
      default: return null;
    }
  };
  const reached = (s: BingoSquare): boolean => {
    switch (s.type) {
      case "free": return true;
      case "votes": return a.votes >= s.n!;
      case "guessScore": return a.guessDays.some((d) => d.reduce((sum, n) => sum + n, 0) >= s.n!);
      case "guessDays": return a.guessDays.length >= s.n!;
      case "guessPerfect": return a.guessDays.some((d) => d.includes(GAMES.guess.perfect));
      case "stake": return a.stakes > 0;
      case "publish": return a.published > 0;
      default: return false;
    }
  };
  const ticks = new Map<number, number[]>();
  squares.forEach((s, i) => {
    if (isStarSquare(s)) {
      const by = mine.find((x) => starFits(s, x.star, solo, x.earlier));
      if (by) ticks.set(i, [by.star.id]);
      return;
    }
    const by = byStars(s) ?? (reached(s) ? [] : null);
    if (by) ticks.set(i, by);
  });
  return ticks;
}

const LINES: { key: string; squares: number[] }[] = [
  ...[0, 1, 2, 3, 4].map((r) => ({ key: `row${r + 1}`, squares: [0, 1, 2, 3, 4].map((c) => r * 5 + c) })),
  ...[0, 1, 2, 3, 4].map((c) => ({ key: `col${c + 1}`, squares: [0, 1, 2, 3, 4].map((r) => r * 5 + c) })),
  { key: "down", squares: [0, 6, 12, 18, 24] },
  { key: "up", squares: [20, 16, 12, 8, 4] },
];
/** The finished lines of a card. */
export const bingoLines = (ticks: ReadonlySet<number> | ReadonlyMap<number, unknown>) => LINES.filter((l) => l.squares.every((i) => ticks.has(i)));

// ---------- making a card ----------

export type Random = () => number;
function shuffled<T>(items: T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const needsNoClear = (s: BingoSquare) => ["guessScore", "guessDays", "guessPerfect", "stake", "publish"].includes(s.type);
const noClearPool = (level: BingoLevel): BingoSquare[] => [
  { type: "guessScore", n: level === "easy" ? 300 : 400 },
  { type: "guessDays", n: 3 },
  { type: "guessDays", n: 5 },
  { type: "guessDays", n: 10 },
  { type: "guessPerfect" },
  { type: "stake" },
  { type: "publish" },
];

/** Every square that needs a clear and fits this card, in random order. A few letters and tiers at most. */
function clearPool(level: BingoLevel, list: BingoStar[], random: Random): BingoSquare[] {
  const range = GAMES.bingo.levels[level];
  const stars = list.filter((s) => inWholeTiers(s.tier, range));
  const solo = soloHacks(list);
  const enough = (s: BingoSquare) => stars.filter((star) => starFits(s, star, solo, [])).length >= GAMES.bingo.minStars;
  const { from, to } = wholeTierSteps(range);
  const tiers = Array.from({ length: to - from + 1 }, (_, i): BingoSquare => ({ type: "tier", n: from + i }));
  const letters = ALPHABET.map((letter): BingoSquare => ({ type: "letter", letter }));
  return shuffled(
    [
      ...STAR_TYPES.filter((t) => t !== "letter" && t !== "tier").map((type): BingoSquare => ({ type })).filter(enough),
      ...shuffled(letters.filter(enough), random).slice(0, 4),
      ...shuffled(tiers.filter(enough), random).slice(0, 4),
      ...OWN_TYPES.map((type): BingoSquare => ({ type })),
      { type: "sameHack", n: 3 },
      { type: "oneDay", n: 2 },
      { type: "clears", n: 3 },
      { type: "clears", n: 5 },
      { type: "votes", n: 3 },
      { type: "pack" },
      { type: "daily" },
      { type: "weekly" },
      { type: "boss" },
    ],
    random,
  );
}

/** A new card. When too few kinds of star fit, "4 clears", "6 clears" and so on fill it up. */
export function makeCard(level: BingoLevel, list: BingoStar[], random: Random = Math.random): BingoSquare[] {
  const { noClear } = GAMES.bingo;
  const clears = clearPool(level, list, random).slice(0, 24 - noClear);
  for (let n = 4; clears.length < 24 - noClear; n += 2) clears.push({ type: "clears", n });
  // At most two about guessing on a number of days, or they'd fill most of the card's easy squares.
  const pool = shuffled(noClearPool(level), random);
  const days = pool.filter((s) => s.type === "guessDays").slice(0, 2);
  const noClears = pool.filter((s) => s.type !== "guessDays" || days.includes(s));
  const squares = shuffled([...clears, ...noClears.slice(0, noClear)], random);
  squares.splice(BINGO_CENTRE, 0, { type: "free" });
  return squares;
}

const same = (a: BingoSquare, b: BingoSquare) => a.type === b.type && a.n === b.n && a.letter === b.letter;
/** Another square for a place on a card: one that needs no clear stays one. Null when nothing else fits. */
export function otherSquare(level: BingoLevel, squares: BingoSquare[], index: number, list: BingoStar[], random: Random = Math.random): BingoSquare | null {
  const pool = needsNoClear(squares[index]!)
    ? shuffled(noClearPool(level), random)
    : [...clearPool(level, list, random), ...Array.from({ length: 25 }, (_, i): BingoSquare => ({ type: "clears", n: i + 2 }))];
  return pool.find((s) => !squares.some((x) => same(x, s))) ?? null;
}

type StarRef = Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
export interface BingoCard {
  level: BingoLevel;
  squares: BingoSquare[];
  /** Everyone with a line, most lines first. */
  players: { player: Pick<PlayerSummary, "slug" | "displayName">; lines: number; ticks: number }[];
}
/** GET /games/bingo */
export interface BingoMonth {
  month: string;
  /** The first day after the month. */
  until: string;
  cards: BingoCard[];
}
/** GET /games/bingo/me: your ticks on each card, by square, with the stars that did it. */
export type MyBingo = Record<BingoLevel, Record<number, StarRef[]>>;
/** GET /mod/games/bingo: cards of months that haven't started. */
export interface BingoCardForReview {
  month: string;
  level: BingoLevel;
  squares: BingoSquare[];
}

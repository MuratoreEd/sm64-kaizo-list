// Rules for the Games tab (docs/GAMES.md): every tunable number, and the pure functions built on them.
import { skillLevel, starValue, tierCenter, TIER_STEPS, wholeTier, type HeaderImage, type PlayerSummary, type StarSummary } from "./index";
import type { BingoLevel } from "./bingo";
import type { ShopItem } from "./shop";

export const GAMES = {
  /** Clears from before this day pay nothing. */
  launch: "2026-12-27",
  /** The days before the first full quarter count towards it, so there's no season that lasts four days. */
  firstSeason: "2027-Q1",
  /** Dates have no time zone, so a date may be off by this many days either way. */
  slackDays: 1,
  /** How long after an event ends a clear of its star can still be submitted. */
  submitGraceHours: 12,
  /** Season badges are given this long after it ends, so late approvals still count. */
  seasonCloseDays: 14,
  seasonBadgePoints: 100,
  rewards: {
    clear: { coins: 10, perSubmission: 50, perDay: 100 },
    vote: { coins: 2, perDay: 20 },
    /** Season points are the star's rating (tierCenter) times pointsPerRating. */
    daily: { coins: 20, pointsPerRating: 2 },
    weekly: { coins: 50, pointsPerRating: 10 },
    /** A fresh clear that fills an empty letter of the alphabet, or lights a dark step of the stairs. */
    letter: { coins: 5 },
    stairs: { coins: 10 },
    /** Finishing a featured pack: this much for each of its stars cleared fresh since it was featured. */
    pack: { perStar: 10, max: 100 },
    /** For a featured pack's author, each time someone is paid for finishing it. */
    author: { coins: 10, perPack: 100 },
    /** A finished day of Guess the Tier: the day's score divided by these, rounded down. */
    guess: { scorePerCoin: 50, scorePerPoint: 100 },
    /** On top of the pot. */
    bounty: { pointsPerRating: 10 },
    /** Each step of First Steps that needs a clear or a vote, and finishing them all. */
    steps: { step: 20, finish: 100 },
    /** Landing a hit on Bowser, and having landed one before he falls. */
    boss: { hit: { points: 10 }, win: { coins: 50, points: 10 } },
    /** Each finished line of a bingo card, and the whole card. */
    bingo: {
      line: { easy: { coins: 10, points: 5 }, medium: { coins: 20, points: 10 }, hard: { coins: 40, points: 20 } },
      full: { coins: 100, points: 50 },
    },
    /** Winning a duel, and playing one to its end. */
    duel: { win: { coins: 30, points: 10 }, finish: { coins: 10, points: 0 } },
  },
  events: {
    /** Whole tiers each kind of star is picked from. */
    tiers: { weekday: [1, 2], weekend: [3, 3], easy: [1, 2], medium: [3, 4], hard: [5, 7] },
    minClears: 2,
    repeatDays: 120,
    /** Picked this far ahead, so mods can look at them and swap one. */
    aheadDays: 7,
  },
  roulette: {
    /** Whole tiers either side of your level. */
    around: 1,
    /** Whole tiers for someone without clears. */
    newcomer: [1, 3],
  },
  stairs: {
    /** Steps lit that give a badge. */
    badges: [10, 20, 30],
    /** Stars suggested for your next step. */
    suggestions: 3,
  },
  packs: {
    minStars: 3,
    maxStars: 30,
    perAccount: 10,
    titleLength: 60,
    descriptionLength: 300,
    noteLength: 100,
    /** A pack with nothing above this whole tier is good for newer players. */
    newcomerTier: 2,
  },
  guess: {
    /** Whole tiers of the day's five clips, one from each, shown in random order. */
    tiers: [[1, 1], [2, 3], [4, 5], [6, 7], [8, 33]],
    perfect: 100,
    /** Points lost for each third of a tier you're off. */
    perStep: 10,
    /** A star isn't used again for this long; tier 8 and up has few clips, so those rest less. */
    repeatDays: 180,
    hardTier: 8,
    hardRepeatDays: 30,
    /** Picked this far ahead, so mods can swap one. */
    aheadDays: 2,
  },
  bounties: {
    /** Fewest coins a player can add to a pot. */
    minStake: 10,
    days: 60,
    /** The site keeps one bounty open in each of these ranges of whole tiers, topped up on Mondays. */
    siteTiers: [[1, 1], [2, 2], [3, 3], [4, 5], [6, 33]],
    /** The site's pot: base + perTier for each whole tier. */
    base: 20,
    perTier: 20,
  },
  firstSteps: {
    /** Starter stars cleared for steps 3, 4 and 5. */
    starters: { one: 1, three: 3, six: 6 },
    maxStarters: 20,
    howToLength: 300,
    /** Clears to watch in step 2. */
    videos: 3,
    /** Listed stars suggested in step 6: the most cleared ones of tier 1. */
    suggestions: 6,
  },
  months: {
    /** The first month of Bowser and bingo. The launch days before it count towards it, as with the first season. */
    first: "2027-01",
    /** A month's clears can be submitted on this many days of the next one. */
    submitDays: 3,
  },
  boss: {
    firstHp: 2000,
    minHp: 1000,
    /** Health is this much times the average damage of the last few months. */
    growth: 1.1,
    averageMonths: 3,
    /** A star at your level. Doubles every two whole tiers above it, halves every two below. */
    damage: 100,
    minDamage: 25,
    maxDamage: 300,
    /** For beating the daily or weekly star again. */
    repeatFactor: 0.5,
    /** The most of his health one player can take, and the most hits one submission lands. */
    playerShare: 0.25,
    hitsPerSubmission: 5,
    /** Past fights shown. */
    past: 6,
  },
  bingo: {
    /** Whole tiers of each card. */
    levels: { easy: [1, 2], medium: [2, 5], hard: [5, 33] },
    /** A square about a kind of star needs this many of them in the card's tiers. */
    minStars: 10,
    /** Squares on each card that need no clear. */
    noClear: 5,
    /** Next month's cards are made this many days before it starts, so mods can swap squares. */
    aheadDays: 7,
  },
  duels: {
    word: "KAIZO",
    /** Letters in a short and a full game. */
    letters: [3, 5],
    roundDays: [3, 7, 14],
    /** The site picks for someone who hasn't by then. */
    pickHours: 48,
    /** An unanswered challenge ends after this. */
    expireDays: 7,
    maxActive: 3,
  },
  shop: {
    titleLength: 40,
    items: { "cap-wing": 300, "cap-metal": 800, "cap-vanish": 1500, title: 150, backdrop: 500 },
  },
} as const;

// ---------- dates, all UTC ----------

const DAY_MS = 24 * 60 * 60 * 1000;

/** Milliseconds of a stored time: ISO, or SQLite's "2027-01-05 12:00:00" (which is UTC). */
export const parseUtc = (at: string) => Date.parse(at.includes("T") ? at : `${at.replace(" ", "T")}Z`);
/** "2027-01-05" for a time in milliseconds. */
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => utcDay(Date.parse(day) + n * DAY_MS);
/** The Monday of the week a day is in. */
export const mondayOf = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

const quarterOf = (day: string) => `${day.slice(0, 4)}-Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;

/** The season a day belongs to, e.g. "2027-Q1". */
export function seasonOf(day: string): string {
  const q = quarterOf(day);
  return q < GAMES.firstSeason ? GAMES.firstSeason : q;
}
export const isSeason = (s: string) => /^\d{4}-Q[1-4]$/.test(s) && s >= GAMES.firstSeason;
/** First day of a season, and the first day after it. */
export function seasonDays(season: string): { from: string; until: string } {
  const year = Number(season.slice(0, 4));
  const q = Number(season.slice(6));
  const first = (y: number, quarter: number) => `${y}-${String((quarter - 1) * 3 + 1).padStart(2, "0")}-01`;
  return {
    from: season === GAMES.firstSeason ? GAMES.launch : first(year, q),
    until: q === 4 ? first(year + 1, 1) : first(year, q + 1),
  };
}
/** The season before, or null for the first one. */
export function previousSeason(season: string): string | null {
  const year = Number(season.slice(0, 4));
  const q = Number(season.slice(6));
  const prev = q === 1 ? `${year - 1}-Q4` : `${year}-Q${q - 1}`;
  return isSeason(prev) ? prev : null;
}
/** Every season up to and including `season`, newest first. */
export function seasonsUpTo(season: string): string[] {
  const out: string[] = [];
  for (let s: string | null = season; s; s = previousSeason(s)) out.push(s);
  return out;
}

/** The month a day belongs to in Bowser and bingo, e.g. "2027-02". */
export const monthOf = (day: string) => (day.slice(0, 7) < GAMES.months.first ? GAMES.months.first : day.slice(0, 7));
/** The month `n` months after (or before) another. */
export function addMonths(month: string, n: number): string {
  const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
}
/** First day of a month, and the first day after it. */
export const monthDays = (month: string) => ({ from: month === GAMES.months.first ? GAMES.launch : `${month}-01`, until: `${addMonths(month, 1)}-01` });
/** Whether a fresh clear counts in a month: dated in it, and submitted in it or in the first days after. */
export const inMonth = (month: string, achievedAt: string | null, submittedAt: string, today: string): boolean =>
  isFresh(achievedAt, today) && monthOf(achievedAt!) === month && utcDay(parseUtc(submittedAt)) < addDays(monthDays(month).until, GAMES.months.submitDays);

/**
 * Whether a clear is fresh: dated, on or after launch (and `from`, for an event), and not in the
 * future. Only fresh clears pay, so old ones submitted in bulk don't.
 */
export function isFresh(achievedAt: string | null, today: string, from: string = GAMES.launch): boolean {
  if (!achievedAt) return false;
  const start = from > GAMES.launch ? from : GAMES.launch;
  return achievedAt >= addDays(start, -GAMES.slackDays) && achievedAt <= addDays(today, GAMES.slackDays);
}

// ---------- daily and weekly star ----------

export type EventKind = "daily" | "weekly";
/** The weekly stars' slot; empty for the daily star. */
export type EventSlot = "" | "easy" | "medium" | "hard";
export interface EventTimes {
  kind: EventKind;
  startsAt: string;
  endsAt: string;
}

/** The last moment a clear can be submitted for an event. */
export const eventClosesAt = (e: Pick<EventTimes, "endsAt">) => new Date(Date.parse(e.endsAt) + GAMES.submitGraceHours * 60 * 60 * 1000).toISOString();
/** Started, and still taking submissions. */
export const eventOpen = (e: EventTimes, now: number) => Date.parse(e.startsAt) <= now && now < Date.parse(eventClosesAt(e));
/** Started and not over yet. */
export const eventRunning = (e: EventTimes, now: number) => Date.parse(e.startsAt) <= now && now < Date.parse(e.endsAt);

/** Whether a "date cleared" fits an event. */
export function inEvent(e: EventTimes, achievedAt: string | null, today: string): boolean {
  const lastDay = utcDay(Date.parse(e.endsAt) - 1);
  return isFresh(achievedAt, today, e.startsAt.slice(0, 10)) && achievedAt! <= addDays(lastDay, GAMES.slackDays);
}

/** What an event star pays. */
export function eventReward(kind: EventKind, tier: number): { coins: number; points: number } {
  const r = GAMES.rewards[kind];
  return { coins: r.coins, points: Math.round(tierCenter(tier) * r.pointsPerRating) };
}

/** Lowest and highest tier step of a range of whole tiers. */
export const wholeTierSteps = ([lo, hi]: readonly [number, number]) => ({ from: TIER_STEPS * (lo - 1) + 1, to: TIER_STEPS * hi });

/** Tier steps an event star is picked from. Weekends get a harder daily star. */
export function eventTiers(slot: EventSlot, day: string): { from: number; to: number } {
  const weekend = [0, 6].includes(new Date(day).getUTCDay());
  return wholeTierSteps(GAMES.events.tiers[slot || (weekend ? "weekend" : "weekday")]);
}

export interface EventToMake {
  kind: EventKind;
  slot: EventSlot;
  startsAt: string;
  endsAt: string;
}

/** Every event that should exist on `today`: from this Monday to GAMES.events.aheadDays from now. */
export function eventsDue(today: string): EventToMake[] {
  const at = (day: string) => `${day}T00:00:00.000Z`;
  const out: EventToMake[] = [];
  const last = addDays(today, GAMES.events.aheadDays);
  for (let day = today; day <= last; day = addDays(day, 1)) out.push({ kind: "daily", slot: "", startsAt: at(day), endsAt: at(addDays(day, 1)) });
  for (let day = mondayOf(today); day <= last; day = addDays(day, 7))
    for (const slot of ["easy", "medium", "hard"] as const) out.push({ kind: "weekly", slot, startsAt: at(day), endsAt: at(addDays(day, 7)) });
  return out;
}

// ---------- roulette ----------

/** The tier steps roulette starts on: around your level, or the easy tiers without clears. */
export function rouletteRange(clearTiers: number[], topTier: number): { from: number; to: number } {
  if (!clearTiers.length) return wholeTierSteps(GAMES.roulette.newcomer);
  const level = wholeTier(Math.round(skillLevel(clearTiers)));
  const top = wholeTier(topTier);
  return wholeTierSteps([Math.max(1, level - GAMES.roulette.around), Math.min(top, level + GAMES.roulette.around)]);
}

export interface RouletteFilter {
  from: number;
  to: number;
  /** A hack's abbreviation, or "". */
  hack: string;
  /** Only stars with exactly one clear. */
  oneClear: boolean;
  /** Star ids to leave out: the ones you've cleared. */
  without?: ReadonlySet<number>;
}

/** The stars a spin can land on. */
export function roulettePool<S extends Pick<StarSummary, "id" | "tier" | "clearCount" | "hacks">>(stars: S[], f: RouletteFilter): S[] {
  return stars.filter(
    (s) =>
      s.tier >= f.from &&
      s.tier <= f.to &&
      (!f.hack || s.hacks.some((h) => h.abbreviation === f.hack)) &&
      (!f.oneClear || s.clearCount === 1) &&
      !f.without?.has(s.id),
  );
}

// ---------- alphabet ----------

export const ALPHABET = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** The first letter A to Z in a name, without its accent: "15 Zesty Gyatts" is Z. Null without one. */
export const firstLetter = (name: string) => name.normalize("NFD").match(/[a-z]/i)?.[0].toUpperCase() ?? null;

/** The letters a star fits: its own name's and its level's. */
export const starLetters = (s: Pick<StarSummary, "stage" | "name">): string[] => [
  ...new Set([firstLetter(s.name), firstLetter(s.stage)].filter((l): l is string => l !== null)),
];

export interface AlphabetBoard<S> {
  /** The hardest cleared star for each filled letter. A star can fill both of its letters. */
  stars: Map<string, S>;
  /** Unfilled letters, A to Z. */
  missing: string[];
  /** What the shown stars are worth together, which breaks ties in the ranking. */
  points: number;
}

/** Someone's alphabet, from the listed stars they've cleared. */
export function alphabetBoard<S extends Pick<StarSummary, "stage" | "name" | "tier">>(clears: S[]): AlphabetBoard<S> {
  const stars = new Map<string, S>();
  for (const s of clears)
    for (const letter of starLetters(s)) {
      const shown = stars.get(letter);
      if (!shown || s.tier > shown.tier) stars.set(letter, s);
    }
  return {
    stars,
    missing: ALPHABET.filter((l) => !stars.has(l)),
    points: [...stars.values()].reduce((sum, s) => sum + starValue(s.tier), 0),
  };
}

// ---------- stairs ----------

export interface Stairs {
  /** Every step that has a star, easiest first. */
  steps: number[];
  lit: Set<number>;
  /** Steps lit from the bottom up without a gap. */
  run: number;
  /** The lowest dark step; null when all are lit. */
  next: number | null;
}

/** Someone's staircase: the tiers they've cleared, on the tiers that have stars. */
export function stairs(clearTiers: Iterable<number>, tiersInUse: Iterable<number>): Stairs {
  const steps = [...new Set(tiersInUse)].sort((a, b) => a - b);
  const cleared = new Set(clearTiers);
  const lit = new Set(steps.filter((t) => cleared.has(t)));
  const gap = steps.findIndex((t) => !lit.has(t));
  return { steps, lit, run: gap === -1 ? steps.length : gap, next: steps[gap] ?? null };
}

/** Good stars to light a step with: its best-known anchor if it has one, then the most cleared. */
export function stepSuggestions<S extends Pick<StarSummary, "tier" | "anchor" | "clearCount">>(stars: S[], tier: number): S[] {
  const onStep = stars.filter((s) => s.tier === tier).sort((a, b) => b.clearCount - a.clearCount);
  const anchor = onStep.find((s) => s.anchor);
  return (anchor ? [anchor, ...onStep.filter((s) => s !== anchor)] : onStep).slice(0, GAMES.stairs.suggestions);
}

/** The badges that come from clears alone, so they aren't stored: the whole alphabet, and the most steps reached. */
export function collectionBadges(clears: Pick<StarSummary, "stage" | "name" | "tier">[]): { alphabet: boolean; stairs: number | null } {
  const lit = new Set(clears.map((s) => s.tier)).size;
  return { alphabet: alphabetBoard(clears).missing.length === 0, stairs: GAMES.stairs.badges.filter((n) => lit >= n).at(-1) ?? null };
}

// ---------- star packs ----------

export type PackStatus = "draft" | "published" | "hidden";

/** What finishing a featured pack pays, from how many of its stars were cleared fresh for it. */
export const packReward = (freshStars: number) => Math.min(GAMES.rewards.pack.max, freshStars * GAMES.rewards.pack.perStar);

// ---------- guess the tier ----------

/** Points for a guess: full marks for the exact third, less for each third off. */
export const guessScore = (guess: number, tier: number) => Math.max(0, GAMES.guess.perfect - GAMES.guess.perStep * Math.abs(guess - tier));

/** What a finished day pays. */
export const guessReward = (total: number) => ({
  coins: Math.floor(total / GAMES.rewards.guess.scorePerCoin),
  points: Math.floor(total / GAMES.rewards.guess.scorePerPoint),
});

/** A day's result to paste somewhere, without giving the answers away. */
export function guessShareText(day: string, scores: number[]): string {
  const total = scores.reduce((sum, s) => sum + s, 0);
  const date = new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const squares = scores.map((s) => (s >= 90 ? "🟩" : s >= 60 ? "🟨" : "🟥")).join("");
  return `Kaizo64 Guess the Tier · ${date} · ${total}/${scores.length * GAMES.guess.perfect}\n${squares}  kaizo64.org/games/guess`;
}

/** YouTube video id from the usual link shapes, or null. */
export function youtubeId(link: string): string | null {
  try {
    const u = new URL(link);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host === "youtu.be") return u.pathname.slice(1) || null;
    if (host === "youtube.com") {
      if (u.pathname === "/watch") return u.searchParams.get("v");
      const m = u.pathname.match(/^\/(?:live|shorts|embed)\/([\w-]+)/);
      return m?.[1] ?? null;
    }
  } catch {
    // not a URL
  }
  return null;
}

// ---------- bounties ----------

/** What the site puts on a star. */
export const sitePot = (tier: number) => GAMES.bounties.base + GAMES.bounties.perTier * wholeTier(tier);

/** Whether a tier step is in a range of whole tiers. */
export const inWholeTiers = (tier: number, [lo, hi]: readonly [number, number]) => wholeTier(tier) >= lo && wholeTier(tier) <= hi;

// ---------- first steps ----------

/** The path, in order. The first two are ticked by hand and stay in the browser. */
export const FIRST_STEPS = ["setup", "watch", "one", "three", "six", "listed", "voted"] as const;
export type FirstStep = (typeof FIRST_STEPS)[number];

/** The steps someone has done, from how many starter stars they've cleared and the rest. */
export function firstStepsDone(p: { ticked?: readonly string[]; starters: number; listed: boolean; voted: boolean }): Set<FirstStep> {
  const need = GAMES.firstSteps.starters;
  return new Set(
    FIRST_STEPS.filter((s) => (s === "listed" || s === "voted" ? p[s] : s === "setup" || s === "watch" ? !!p.ticked?.includes(s) : p.starters >= need[s])),
  );
}

/** Seconds into a video its link starts at: ?t=95, ?t=1m35s or ?start=95. */
export function videoStart(link: string): number {
  try {
    const u = new URL(link);
    const t = u.searchParams.get("t") ?? u.searchParams.get("start") ?? "";
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
  } catch {
    return 0;
  }
}

// ---------- API shapes ----------

/** A star of First Steps. Most aren't on the list: they're too easy for it. */
export interface StarterStar extends StarSummary {
  archived: boolean;
  /** How to reach it: which course, or a save file. */
  howTo: string | null;
  downloads: { name: string; url: string }[];
  /** A clear to watch. */
  videoUrl: string | null;
}
/** GET /games/first-steps/me */
export interface MyFirstSteps {
  /** Starter stars you've cleared, by id. */
  starters: number[];
  /** Stars you've submitted that wait for a mod, by id. */
  pending: number[];
  /** You have a clear on the list. */
  listed: boolean;
  /** You've voted on a tier. */
  voted: boolean;
}
/** PUT /mod/games/first-steps: every starter star, in order. */
export type StartersInput = { starId: number; howTo: string | null }[];

type StarRef = Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
type PlayerRef = Pick<PlayerSummary, "slug" | "displayName">;

/** GET /games/packs: the published ones. Archived stars are left out. */
export interface PackSummary {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  status: PackStatus;
  featured: boolean;
  /** Who made it; no slug for an account without a player. */
  author: { slug: string | null; displayName: string };
  /** Star ids, in the author's order. */
  stars: number[];
  /** How many players have cleared them all. */
  finished: number;
  /** The level picture of its hardest star that has one. */
  picture: HeaderImage | null;
}
/** GET /games/packs/:slug */
export interface PackDetail extends PackSummary {
  /** The author's notes, by star id. */
  notes: Record<number, string>;
  finishers: PlayerRef[];
  /** You made it. */
  mine: boolean;
}
export interface PackInput {
  title: string;
  description: string | null;
  stars: { starId: number; note: string | null }[];
}
/** GET /mod/games/packs: packs with reports, and hidden ones. */
export interface PackForReview {
  id: number;
  slug: string;
  title: string;
  status: PackStatus;
  author: string;
  reports: { by: string; reason: string; createdAt: string }[];
}
export type PackAction = "feature" | "unfeature" | "hide" | "unhide" | "dismiss";

/** What a guess turned out to be. */
export interface GuessAnswer {
  round: number;
  guess: number;
  score: number;
  tier: number;
  star: StarRef;
  /** The average guess so far, as a tier step, and how many there are. */
  average: number;
  guesses: number;
}
/** GET /games/guess/today: the clips, without what they are. */
export interface GuessDay {
  day: string;
  rounds: { round: number; videoId: string }[];
  /** The hardest tier on the list, where the slider ends. */
  topTier: number;
  /** Your answers so far, when you're logged in. */
  answers: GuessAnswer[];
}
/** GET /mod/games/guess: clips from today on. */
export interface GuessPick {
  day: string;
  round: number;
  star: StarRef;
  videoUrl: string;
  /** Someone has guessed, so it can't be swapped. */
  taken: boolean;
}

export interface Bounty {
  id: number;
  star: StarRef;
  pot: number;
  /** The site's part of the pot; 0 when only players put it up. */
  sitePot: number;
  /** Who added coins, most first. */
  stakes: { player: { slug: string | null; displayName: string }; coins: number }[];
  startsAt: string;
  endsAt: string;
}
/** GET /games/bounties */
export interface BountyBoard {
  /** Biggest pot first. */
  open: Bounty[];
  /** Newest first. */
  claims: { id: number; star: StarRef; pot: number; player: PlayerRef; claimedAt: string }[];
}

/** GET /games/alphabet, best first. */
export interface AlphabetEntry {
  rank: number;
  player: Pick<PlayerSummary, "id" | "slug" | "displayName">;
  letters: number;
  points: number;
}
/** GET /games/stairs, best first. */
export interface StairsEntry {
  rank: number;
  player: Pick<PlayerSummary, "id" | "slug" | "displayName">;
  steps: number;
  run: number;
}

export type RewardKind = "clear" | "vote" | "daily" | "weekly" | "letter" | "stairs" | "pack" | "author" | "guess" | "stake" | "refund" | "bounty" | "steps" | "boss" | "bingo" | "duel" | "shop" | "mod";

/** GET /games/events. A pick that hasn't started is never in it. */
export interface StarEvent extends EventTimes {
  id: number;
  slot: EventSlot;
  /** The star, with the tier it had when it was picked, which decides the payout. */
  star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
  /** Who has cleared it for the event, first to submit first. */
  entries: { player: Pick<PlayerSummary, "slug" | "displayName">; videoUrl: string | null }[];
}
export interface StarEvents {
  /** The ones on now. */
  current: StarEvent[];
  /** Newest first. */
  past: StarEvent[];
}

/** GET /games/me */
export interface MyGames {
  coins: number;
  season: { id: string; points: number; rank: number | null };
  /** Your submissions for recent events, by event id. */
  events: Record<number, "pending" | "approved">;
}

/** One line of your coin history. */
export interface RewardEntry {
  id: number;
  kind: RewardKind;
  coins: number;
  points: number;
  /** The star it was for (and the letter it filled or the tier step it lit), or a mod's reason. */
  note: { star?: string; slug?: string; letter?: string; step?: number; pack?: string; packSlug?: string; day?: string; score?: number; firstStep?: FirstStep | "finish"; month?: string; level?: BingoLevel; duel?: number; opponent?: string; item?: ShopItem; reason?: string } | null;
  createdAt: string;
  /** The clear was removed, so it no longer counts. */
  revoked: boolean;
}

export interface SeasonEntry {
  rank: number;
  player: Pick<PlayerSummary, "id" | "slug" | "displayName">;
  points: number;
  /** Points by what they were for. */
  sources: Partial<Record<RewardKind, number>>;
}
export interface SeasonBoard {
  season: string;
  /** First day, and the first day after it. */
  from: string;
  until: string;
  /** Every season so far, newest first. */
  seasons: string[];
  entries: SeasonEntry[];
}

export type BadgeKey = "season-1" | "season-2" | "season-3" | "season-100" | "first-steps" | "bowser" | "bingo";
export interface Badge {
  key: BadgeKey;
  /** The season it's from; the month for Bowser and bingo. */
  season: string;
}

/** GET /mod/games/events: running and upcoming picks. */
export interface EventPick extends EventTimes {
  id: number;
  slot: EventSlot;
  star: Pick<StarSummary, "id" | "slug" | "stage" | "name" | "tier">;
  /** The mod who chose it; null when the site picked it. */
  pickedBy: string | null;
  /** Someone has submitted for it, so it can't be swapped. */
  taken: boolean;
}

/** What a submission says about the event it's for. */
export interface SubmissionEvent {
  kind: EventKind;
  slot: EventSlot;
  startsAt: string;
  /** They already have a clear of this star, so approving adds none. */
  repeat: boolean;
}

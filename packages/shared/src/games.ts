// Rules for the Games tab (docs/GAMES.md): every tunable number, and the pure functions built on them.
import { skillLevel, starValue, tierCenter, TIER_STEPS, wholeTier, type PlayerSummary, type StarSummary } from "./index";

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

// ---------- API shapes ----------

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

export type RewardKind = "clear" | "vote" | "daily" | "weekly" | "letter" | "stairs" | "mod";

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
  note: { star?: string; slug?: string; letter?: string; step?: number; reason?: string } | null;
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

export type BadgeKey = "season-1" | "season-2" | "season-3" | "season-100";
export interface Badge {
  key: BadgeKey;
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

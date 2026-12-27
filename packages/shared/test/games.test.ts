// Games rules (docs/GAMES.md): dates and seasons, fresh clears, event stars and roulette.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  alphabetBoard,
  collectionBadges,
  eventOpen,
  eventReward,
  eventsDue,
  eventTiers,
  inEvent,
  firstLetter,
  isFresh,
  mondayOf,
  previousSeason,
  roulettePool,
  rouletteRange,
  seasonDays,
  seasonOf,
  seasonsUpTo,
  stairs,
  starLetters,
  starValue,
  stepSuggestions,
} from "../src/index";

const daily = { kind: "daily" as const, startsAt: "2027-01-05T00:00:00.000Z", endsAt: "2027-01-06T00:00:00.000Z" };

describe("seasons", () => {
  it("are calendar quarters, and the launch days join the first one", () => {
    assert.equal(seasonOf("2026-12-28"), "2027-Q1");
    assert.equal(seasonOf("2027-03-31"), "2027-Q1");
    assert.equal(seasonOf("2027-04-01"), "2027-Q2");
    assert.equal(seasonOf("2027-12-31"), "2027-Q4");
    assert.deepEqual(seasonDays("2027-Q1"), { from: "2026-12-27", until: "2027-04-01" });
    assert.deepEqual(seasonDays("2027-Q4"), { from: "2027-10-01", until: "2028-01-01" });
    assert.equal(previousSeason("2027-Q1"), null);
    assert.equal(previousSeason("2028-Q1"), "2027-Q4");
    assert.deepEqual(seasonsUpTo("2027-Q3"), ["2027-Q3", "2027-Q2", "2027-Q1"]);
  });
});

describe("fresh clears", () => {
  it("need a date from launch on, a day's slack either way, and not the future", () => {
    assert.equal(isFresh(null, "2027-01-05"), false);
    assert.equal(isFresh("2026-12-25", "2027-01-05"), false);
    assert.equal(isFresh("2026-12-26", "2027-01-05"), true);
    assert.equal(isFresh("2027-01-06", "2027-01-05"), true);
    assert.equal(isFresh("2027-01-07", "2027-01-05"), false);
  });
  it("must fit the event's days for an event", () => {
    const fits = (d: string | null) => inEvent(daily, d, "2027-01-10");
    assert.deepEqual(["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"].map(fits), [false, true, true, true, false]);
    assert.equal(fits(null), false);
  });
});

describe("event stars", () => {
  it("take submissions until 12 hours after the end", () => {
    const at = (t: string) => eventOpen(daily, Date.parse(t));
    assert.equal(at("2027-01-04T23:59:59Z"), false);
    assert.equal(at("2027-01-05T00:00:00Z"), true);
    assert.equal(at("2027-01-06T11:59:59Z"), true);
    assert.equal(at("2027-01-06T12:00:00Z"), false);
  });
  it("pay by the star's rating", () => {
    assert.deepEqual(eventReward("daily", 2), { coins: 20, points: 2 }); // Mid 1
    assert.deepEqual(eventReward("weekly", 18), { coins: 50, points: 63 }); // High 6
  });
  it("are due for the week and the next days, on Mondays and midnights", () => {
    assert.equal(mondayOf("2027-01-03"), "2026-12-28"); // a Sunday
    assert.equal(mondayOf("2027-01-04"), "2027-01-04");
    const due = eventsDue("2027-01-06");
    assert.equal(due.filter((e) => e.kind === "daily").length, 8);
    assert.deepEqual([...new Set(due.filter((e) => e.kind === "weekly").map((e) => e.startsAt.slice(0, 10)))], ["2027-01-04", "2027-01-11"]);
    assert.equal(due.find((e) => e.kind === "weekly")!.endsAt, "2027-01-11T00:00:00.000Z");
  });
  it("come from tiers 1–2 on weekdays and tier 3 on weekends", () => {
    assert.deepEqual(eventTiers("", "2027-01-08"), { from: 1, to: 6 });
    assert.deepEqual(eventTiers("", "2027-01-09"), { from: 7, to: 9 });
    assert.deepEqual(eventTiers("hard", "2027-01-04"), { from: 13, to: 21 });
  });
});

describe("roulette", () => {
  it("starts a tier either side of your level, or on T1–T3", () => {
    assert.deepEqual(rouletteRange([], 34), { from: 1, to: 9 });
    assert.deepEqual(rouletteRange([11, 11, 11, 11, 11, 1], 34), { from: 7, to: 15 }); // level Mid 4
    assert.deepEqual(rouletteRange([1], 34), { from: 1, to: 6 });
    assert.deepEqual(rouletteRange([34], 34), { from: 31, to: 36 });
  });
  it("keeps to every filter", () => {
    const hack = (abbreviation: string) => [{ id: 1, abbreviation, name: null }];
    const stars = [
      { id: 1, tier: 3, clearCount: 1, hacks: hack("A") },
      { id: 2, tier: 4, clearCount: 1, hacks: hack("A") },
      { id: 3, tier: 5, clearCount: 2, hacks: hack("B") },
      { id: 4, tier: 6, clearCount: 1, hacks: hack("B") },
    ];
    const ids = (f: Partial<Parameters<typeof roulettePool>[1]>) => roulettePool(stars, { from: 4, to: 6, hack: "", oneClear: false, ...f }).map((s) => s.id);
    assert.deepEqual(ids({}), [2, 3, 4]);
    assert.deepEqual(ids({ hack: "B" }), [3, 4]);
    assert.deepEqual(ids({ oneClear: true, without: new Set([2]) }), [4]);
  });
});

describe("alphabet", () => {
  const star = (stage: string, name: string, tier: number) => ({ stage, name, tier });
  it("uses the first letter, past digits and accents, of the star and its level", () => {
    assert.equal(firstLetter("15 Zesty Gyatts"), "Z");
    assert.equal(firstLetter("Élan"), "E");
    assert.equal(firstLetter("120!"), null);
    assert.deepEqual(starLetters(star("Xishuangbanna Rainforest", "Red Coins", 4)), ["R", "X"]);
    assert.deepEqual(starLetters(star("Bowser", "Big Bob", 4)), ["B"]);
  });
  it("shows the hardest star for each letter and adds up their points", () => {
    const easy = star("Alpha", "Bob", 1);
    const hard = star("Alpha", "Cat", 9);
    const board = alphabetBoard([easy, hard]);
    assert.equal(board.stars.get("A"), hard);
    assert.equal(board.stars.get("B"), easy);
    assert.equal(board.missing.length, 23);
    assert.equal(board.points, 2 * starValue(9) + starValue(1));
    assert.equal(alphabetBoard([]).missing.length, 26);
  });
});

describe("stairs", () => {
  it("skips tiers without stars and finds the lowest gap", () => {
    const s = stairs([1, 2, 5, 7, 7, 6], [7, 5, 2, 1, 4]); // 6 has no star any more
    assert.deepEqual(s.steps, [1, 2, 4, 5, 7]);
    assert.equal(s.lit.size, 4);
    assert.equal(s.run, 2);
    assert.equal(s.next, 4);
  });
  it("starts at the bottom without clears, and ends when all are lit", () => {
    assert.deepEqual([stairs([], [1, 2]).run, stairs([], [1, 2]).next], [0, 1]);
    assert.deepEqual([stairs([1, 2], [1, 2]).run, stairs([1, 2], [1, 2]).next], [2, null]);
  });
  it("suggests an anchor first, then the most cleared", () => {
    const at = (id: number, clearCount: number, anchor = false, tier = 3) => ({ id, tier, clearCount, anchor });
    const picks = stepSuggestions([at(1, 5), at(2, 9), at(3, 2, true), at(4, 7), at(5, 99, false, 4)], 3);
    assert.deepEqual(picks.map((s) => s.id), [3, 2, 4]);
  });
  it("gives a badge for the most steps reached", () => {
    const clears = (n: number) => Array.from({ length: n }, (_, i) => ({ stage: "A", name: "B", tier: i + 1 }));
    assert.deepEqual(collectionBadges(clears(9)), { alphabet: false, stairs: null });
    assert.equal(collectionBadges(clears(29)).stairs, 20);
  });
});

// Rules of the Bowser fight, bingo and duels (docs/GAMES.md, items 11 to 13).
import assert from "node:assert/strict";
import { it } from "node:test";
import {
  addMonths, BINGO_CENTRE, BINGO_LEVELS, bingoLines, bingoTicks, bossDamage, bossHp, countHits, duelLoser, duelOptions, duelRange, duelWord, GAMES, inMonth, makeCard, monthOf, otherSquare,
  squareLabel, squareText, starFits,
  type BingoActivity, type BingoSquare, type BingoStar, type BingoType,
} from "../src/index";

const star = (id: number, extra: Partial<BingoStar> = {}): BingoStar => ({ id, stage: "Stage", name: `Star ${id}`, tier: 1, anchor: false, clearCount: 2, hacks: [{ id: 1 }], ...extra });
const nothing: BingoActivity = { clears: [], guessDays: [], votes: 0, stakes: 0, published: 0, pack: null, daily: null, weekly: null };

it("months: the launch days belong to the first one, and clears can come in until the 3rd", () => {
  assert.equal(monthOf("2026-12-28"), "2027-01");
  assert.equal(monthOf("2027-02-01"), "2027-02");
  assert.equal(addMonths("2027-01", -1), "2026-12");
  assert.equal(addMonths("2027-11", 3), "2028-02");
  assert.ok(inMonth("2027-02", "2027-02-28", "2027-03-03 23:59:00", "2027-03-05"));
  assert.ok(!inMonth("2027-02", "2027-02-28", "2027-03-04 00:00:00", "2027-03-05"));
  assert.ok(!inMonth("2027-02", "2027-03-01", "2027-03-01 10:00:00", "2027-03-05"));
  assert.ok(!inMonth("2027-02", null, "2027-02-10 10:00:00", "2027-03-05"));
});

it("Bowser: damage fits the player's level", () => {
  assert.deepEqual([bossDamage(20, 0), bossDamage(10, 10), bossDamage(16, 10), bossDamage(4, 10), bossDamage(1, 30), bossDamage(33, 1)], [100, 100, 200, 50, 25, 300]);
});

it("Bowser: five hits a submission, and a quarter of his health each", () => {
  const hit = (userId: number, group: string, damage: number, at = "2027-01-01") => ({ userId, group, damage, at });
  const run = countHits(Array.from({ length: 9 }, (_, i) => hit(1, "a", 10 * (i + 1))), 10_000);
  assert.equal(run.reduce((sum, h) => sum + h.damage, 0), 90 + 80 + 70 + 60 + 50);
  const capped = countHits([hit(1, "b", 300, "2027-01-02"), hit(1, "a", 300), hit(1, "c", 300, "2027-01-03"), hit(2, "d", 100, "2027-01-04")], 1000);
  assert.deepEqual(capped.map((h) => h.damage), [250, 0, 0, 100]);
});

it("Bowser: health follows the last three months", () => {
  assert.equal(bossHp([]), GAMES.boss.firstHp);
  assert.equal(bossHp([100, 200]), GAMES.boss.minHp);
  assert.equal(bossHp([3000, 2000, 1000, 90_000]), 2200);
});

it("bingo: kinds of stars are told apart by name", () => {
  const is = (type: BingoType, name: string, stage = "Stage") => starFits({ type }, star(1, { name, stage }), new Set(), []);
  assert.deepEqual(["Red Coins (Demo)", "These Reds", "Bloodred Coins of Ruin", "Dark Red Flare", "Discolored"].map((n) => is("reds", n)), [true, true, true, false, false]);
  assert.deepEqual(["100 Coins", "120 Coins", "Faithless 100 Coins", "50 Coins", "1000 Coins"].map((n) => is("coins100", n)), [true, true, true, false, false]);
  assert.deepEqual([is("secrets", "Hexagram Secrets"), is("secrets", "Secret Mission"), is("bowser", "Star", "Bowser's Blood"), is("bowser", "Bowser", "Castle")], [true, false, true, false]);
});

it("bingo: squares about what you had cleared look only at earlier clears", () => {
  const first = star(1, { tier: 2, name: "Alpha", stage: "Beach" });
  const fits = (type: BingoType, s: BingoStar, earlier: BingoStar[]) => starFits({ type }, s, new Set([9]), earlier);
  assert.deepEqual((["newHack", "newLetter", "newStep", "hardest"] as const).map((t) => fits(t, first, [])), [true, true, true, true]);
  assert.deepEqual((["newHack", "newLetter", "newStep", "hardest"] as const).map((t) => fits(t, { ...first, id: 2 }, [first])), [false, false, false, false]);
  assert.ok(fits("hardest", star(3, { tier: 3 }), [first]) && fits("soloHack", star(3, { hacks: [{ id: 9 }] }), []));
  assert.equal(starFits({ type: "stake" }, first, new Set(), []), null);
});

it("bingo: ticks and lines, only from this month and inside the card's tiers", () => {
  const squares: BingoSquare[] = Array.from({ length: 25 }, () => ({ type: "stake" }));
  squares[0] = { type: "tier", n: 2 };
  squares[1] = { type: "oneDay", n: 2 };
  squares[2] = { type: "sameHack", n: 3 };
  squares[3] = { type: "guessScore", n: 300 };
  squares[4] = { type: "boss" };
  squares[BINGO_CENTRE] = { type: "free" };
  const at = (id: number, tier: number, day: string, counts = true) => ({ star: star(id, { tier }), day, counts });
  const did: BingoActivity = { ...nothing, clears: [at(1, 2, "2026-01-01", false), at(2, 2, "2027-01-02"), at(3, 1, "2027-01-02"), at(4, 20, "2027-01-02")], guessDays: [[60, 60, 60, 60, 60]] };
  const ticks = bingoTicks("easy", squares, did, new Set());
  assert.deepEqual([...ticks], [[0, [2]], [1, [2, 3]], [3, []], [4, [2]], [12, []]]); // the hard star isn't in range, so only two from one hack
  assert.equal(bingoLines(ticks).length, 0);
  did.clears.push(at(5, 3, "2027-01-04"));
  assert.deepEqual(bingoLines(bingoTicks("easy", squares, did, new Set())).map((l) => l.key), ["row1"]);
  assert.equal(bingoLines(new Set(Array.from({ length: 25 }, (_, i) => i))).length, 12);
});

it("bingo: cards are full, varied, and keep five squares that need no clear", () => {
  const many = Array.from({ length: 900 }, (_, i) => star(i, { tier: (i % 30) + 1, name: i % 3 ? "Red Coins" : `${"ABCDEFGHIJ"[i % 10]} secrets`, clearCount: i % 5 ? 1 : 30, hacks: [{ id: i % 40 }] }));
  const free = (s: BingoSquare) => ["guessScore", "guessDays", "guessPerfect", "stake", "publish"].includes(s.type);
  for (const list of [many, [star(1)]])
    for (const level of BINGO_LEVELS)
      for (let run = 0; run < 20; run++) {
        const card = makeCard(level, list);
        assert.equal(card.length, 25);
        assert.equal(card[BINGO_CENTRE]!.type, "free");
        assert.equal(card.filter(free).length, GAMES.bingo.noClear);
        assert.ok(card.filter((s) => s.type === "guessDays").length <= 2);
        assert.equal(new Set(card.map((s) => JSON.stringify(s))).size, 25);
        assert.ok(card.every((s) => squareLabel(s) && squareText(s)));
        const at = run === BINGO_CENTRE ? 13 : run;
        const other = otherSquare(level, card, at, list);
        if (other) assert.ok(!card.some((s) => JSON.stringify(s) === JSON.stringify(other)) && free(other) === free(card[at]!));
      }
});

it("duels: who loses, what can be picked and the suggested range", () => {
  assert.deepEqual([duelWord(0, 5), duelWord(2, 5), duelWord(9, 3)], ["", "KA", "KAI"]);
  assert.deepEqual([duelLoser(2, 2, 3), duelLoser(3, 1, 3), duelLoser(3, 3, 3), duelLoser(3, 4, 3)], [null, "challenger", null, "opponent"]);
  const mine = [1, 2, 3, 4].map((id) => ({ id, tier: id }));
  assert.deepEqual(duelOptions(mine, new Set([2]), { from: 2, to: 4 }, new Set([3])).map((s) => s.id), [4]);
  const stars = (from: number, ...tiers: number[]) => tiers.map((tier, i) => ({ id: from + i, tier }));
  assert.deepEqual(duelRange(stars(1, 20, 20, 5, 5, 5), stars(10, 5, 5, 5)), { from: 1, to: 9 });
  assert.deepEqual(duelRange(stars(1, 20, 20, 2, 2, 2), stars(10, 14, 14, 14)).from, 1, "wider when one has too little to pick from");
  assert.deepEqual(duelRange(stars(1, 5), stars(1, 5)), { from: 1, to: 9 }, "the plain one when nothing helps");
});

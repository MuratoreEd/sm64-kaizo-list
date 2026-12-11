// Tier scale, points, vote weighing and list pages (docs/TIER_SYSTEM.md). Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  consensusTier,
  groupPages,
  pageLabel,
  starValue,
  tierCenter,
  tierFromRating,
  tierLabel,
  tierShort,
  voteWeight,
  weightNeeded,
  wholeTier,
} from "../src/index";

describe("tierFromRating: a sheet rating to its third", () => {
  const cases: [rating: number, label: string][] = [
    [0.3, "Low 1"], // below the floor
    [0.5, "Low 1"],
    [0.83, "Low 1"],
    [0.84, "Mid 1"],
    [1.16, "Mid 1"],
    [1.17, "High 1"],
    [1.49, "High 1"],
    [1.5, "Low 2"],
    [5.5, "Low 6"],
    [5.83, "Low 6"],
    [5.84, "Mid 6"],
    [6, "Mid 6"],
    [6.16, "Mid 6"],
    [6.17, "High 6"],
    [6.49, "High 6"],
    [6.5, "Low 7"],
    [11.5, "Low 12"],
  ];
  for (const [rating, label] of cases) it(`${rating} → ${label}`, () => assert.equal(tierLabel(tierFromRating(rating)), label));
});

describe("tier labels", () => {
  it("numbers steps Low 1 = 1, Mid 1 = 2, High 1 = 3, Low 2 = 4", () => {
    assert.deepEqual([1, 2, 3, 4].map(tierLabel), ["Low 1", "Mid 1", "High 1", "Low 2"]);
  });
  it("writes the short form with − and +", () => {
    assert.deepEqual([16, 17, 18].map(tierShort), ["6−", "6", "6+"]);
  });
  it("puts Mid N at rating N", () => {
    assert.equal(tierCenter(17), 6);
    assert.equal(wholeTier(18), 6);
  });
});

describe("starValue", () => {
  it("is 2000 at Mid 1 and 1.5625× per whole tier", () => {
    assert.equal(starValue(2), 2000);
    assert.equal(starValue(5), 3125);
    assert.ok(starValue(1) < starValue(2) && starValue(2) < starValue(3));
  });
});

describe("vote weight", () => {
  it("weighs a bracket of up to 1.5 steps fully, wider ones less", () => {
    assert.equal(voteWeight(1, 17, 17), 1);
    assert.ok(Math.abs(voteWeight(3, 17, 17) - Math.SQRT1_2) < 1e-9);
    assert.equal(voteWeight(6, 17, 17), 0.5);
  });
  it("weighs picks far from the voter's level less", () => {
    assert.equal(voteWeight(1, 17, 23), 1); // 6 steps above: still full
    assert.equal(voteWeight(1, 17, 29), 0.5); // 12 above
    assert.equal(voteWeight(1, 17, 30), 0.25); // 13 above
    assert.equal(voteWeight(1, 17, 5), 1); // 12 below: still full
    assert.equal(voteWeight(1, 17, 4), 0.5); // 13 below
  });
  it("needs 1.4, or 0.7 for a star with one clear", () => {
    assert.deepEqual([0, 1, 2, 10].map(weightNeeded), [0.7, 0.7, 1.4, 1.4]);
  });
});

describe("consensusTier", () => {
  it("is null with no votes", () => assert.equal(consensusTier([]), null));
  it("takes the weighted median", () => {
    assert.equal(consensusTier([{ tier: 10, weight: 1 }, { tier: 12, weight: 0.5 }, { tier: 14, weight: 0.4 }]), 10);
    assert.equal(consensusTier([{ tier: 10, weight: 0.5 }, { tier: 12, weight: 1 }, { tier: 14, weight: 0.4 }]), 12);
  });
  it("rounds an even split toward the current tier", () => {
    const votes = [{ tier: 12, weight: 1 }, { tier: 13, weight: 1 }];
    assert.equal(consensusTier(votes, 13), 13);
    assert.equal(consensusTier(votes, 12), 12);
    assert.equal(consensusTier([{ tier: 10, weight: 1 }, { tier: 14, weight: 1 }], 20), 12); // the middle is a whole step
  });
  it("never goes below Low 1", () => assert.equal(consensusTier([{ tier: 0, weight: 1 }]), 1));
});

describe("pageLabel", () => {
  const cases: [from: number, to: number, label: string][] = [
    [19, 36, "T7 – T12"], // Low 7 to High 12
    [16, 18, "T6"],
    [8, 9, "T3 – T3+"],
    [6, 6, "T2+"],
    [1, 2, "T1− – T1"],
    [18, 21, "T6+ – T7"],
  ];
  for (const [from, to, label] of cases) it(`${from}–${to} → ${label}`, () => assert.equal(pageLabel({ from, to }), label));
});

describe("groupPages", () => {
  // Stars per step on the list (2026-12-10).
  const live = new Map([
    [1, 40], [2, 145], [3, 125], [4, 99], [5, 111], [6, 109], [7, 105], [8, 52], [9, 61], [10, 56], [11, 54], [12, 42],
    [13, 32], [14, 35], [15, 22], [16, 36], [17, 28], [18, 23], [19, 24], [20, 9], [21, 15], [22, 6], [23, 9], [24, 5],
    [25, 6], [26, 6], [27, 3], [28, 2], [29, 1], [30, 1], [32, 1], [34, 1],
  ]);
  it("cuts at whole tiers, splits only big ones, and folds in small pages", () => {
    assert.deepEqual(
      groupPages(live).map((p) => `${pageLabel(p)} (${p.count})`),
      ["T7 – T12 (89)", "T6 (87)", "T5 (89)", "T4 (152)", "T3 – T3+ (113)", "T3− (105)", "T2+ (109)", "T2 (111)", "T2− (99)", "T1+ (125)", "T1− – T1 (185)"],
    );
  });
  it("counts every star once", () => {
    const pages = groupPages(live);
    assert.equal(pages.reduce((s, p) => s + p.count, 0), [...live.values()].reduce((s, n) => s + n, 0));
    for (let i = 1; i < pages.length; i++) assert.equal(pages[i]!.to, pages[i - 1]!.from - 1);
  });
  it("keeps a lone small list on one page", () => {
    assert.deepEqual(groupPages(new Map([[17, 5]])), [{ from: 16, to: 18, count: 5 }]);
  });
});

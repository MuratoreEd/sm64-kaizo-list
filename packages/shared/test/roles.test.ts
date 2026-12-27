// Roles and beta features.
import assert from "node:assert/strict";
import { it } from "node:test";
import { canUse, FEATURES, hasRole, ROLES } from "../src/index";

it("gives each role everything below it and nothing above it", () => {
  assert.deepEqual([...ROLES], ["user", "beta", "mod", "admin"]);
  ROLES.forEach((role, i) => ROLES.forEach((needed, j) => assert.equal(hasRole(role, needed), i >= j, `${role} / ${needed}`)));
  assert.equal(hasRole(null, "user"), false);
});

it("opens a feature to its audience only", () => {
  const before = FEATURES.games;
  try {
    FEATURES.games = "beta";
    assert.deepEqual([null, ...ROLES].map((r) => canUse(r, "games")), [false, false, true, true, true]);
    FEATURES.games = "everyone";
    assert.equal(canUse(null, "games"), true);
  } finally {
    FEATURES.games = before;
  }
});

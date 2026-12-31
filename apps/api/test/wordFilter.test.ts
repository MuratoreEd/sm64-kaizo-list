import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { wordsAllowed } from "../src/wordFilter";

test("slurs are refused, however they're spelled", () => {
  for (const s of ["faggot", "F4GG0T", "f a g g o t", "f.a.g.g.o.t", "fàggöt", "faaaggggot", "kike", "retarded stars", "tr4nny", "chink", "dykes", "sieg heil"]) assert.equal(wordsAllowed(s), false, s);
});

test("swearing and innocent words that contain a blocked one are fine", () => {
  for (const s of [
    "Damn hard shit", "What the fuck", "Bitch of a star", "Spicy lava stars", "Spice Mountain", "A chink in the armour",
    "Pakistan", "Snigger", "Niger", "Hell and back", "S T A R S", "A B C D E", "Scunthorpe", "Raccoon City", "Suspicious", "Vandyke Brown", "Flame retardant", "Klutz", "日本語のタイトル", "100 Coins",
  ])
    assert.equal(wordsAllowed(s), true, s);
});

test("no star, level, hack or player on the list is refused", (t) => {
  const file = fileURLToPath(new URL("../../../data/import.json", import.meta.url));
  if (!existsSync(file)) return t.skip("no data/import.json");
  const strings = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") v.startsWith("http") || strings.add(v);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(JSON.parse(readFileSync(file, "utf8")));
  assert.ok(strings.size > 500);
  assert.deepEqual([...strings].filter((s) => !wordsAllowed(s)), []);
});

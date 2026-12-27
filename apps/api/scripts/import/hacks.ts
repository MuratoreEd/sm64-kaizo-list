// Fills in missing hack names, creators and links from data/hack-details.json, a hand-checked list of
// matches with sm64romhacks.com (https://sm64romhacks.com/api/v1/hacks) and romhacking.com. Only blank
// fields are filled: whatever a mod entered stays. Each change is in the history and can be reverted.
//
//   npm run import:hacks                          dry run: shows what would change
//   npm run import:hacks -- --apply               write it to local.db
//   npm run import:hacks -- --apply --live --yes  write it to the live database (apps/api/.env)
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { logAction } from "../../src/audit";
import { clearCache } from "../../src/cache";
import { createDb } from "../../src/db/client";
import { hacks } from "../../src/db/schema";
import { requireConfirmationForRemote, scriptEnv } from "../guard";
import { dataPath } from "./common";

const FIELDS = ["name", "creators", "url"] as const;
type Details = { abbreviation: string; why: string } & Partial<Record<(typeof FIELDS)[number], string>>;

const list = JSON.parse(readFileSync(dataPath("hack-details.json"), "utf8")) as Details[];
const apply = process.argv.includes("--apply");
const env = scriptEnv();
if (apply) requireConfirmationForRemote(env.TURSO_DATABASE_URL, "fill in hack details on");
const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
const db = createDb(client);

const byAbbreviation = new Map((await db.select().from(hacks)).map((h) => [h.abbreviation, h]));
let changed = 0;
for (const d of list) {
  const hack = byAbbreviation.get(d.abbreviation);
  if (!hack) {
    console.log(`${d.abbreviation}: not on the site, skipped`);
    continue;
  }
  const blank = FIELDS.filter((f) => d[f] && !hack[f]);
  if (!blank.length) {
    console.log(`${d.abbreviation}: already filled in`);
    continue;
  }
  const before = Object.fromEntries(blank.map((f) => [f, hack[f]]));
  const after = Object.fromEntries(blank.map((f) => [f, d[f]]));
  console.log(`${d.abbreviation}: ${blank.map((f) => `${f} = ${d[f]}`).join(" | ")}`);
  if (apply) {
    await db.transaction(async (tx) => {
      await tx.update(hacks).set(after).where(eq(hacks.id, hack.id));
      await logAction(tx, null, "hack.update", { type: "hack", id: hack.id }, before, after);
    });
  }
  changed++;
}
if (apply && changed) await clearCache(db);
console.log(`\n${changed} hack${changed === 1 ? "" : "s"} ${apply ? "filled in" : "to fill in. Nothing changed (pass --apply)"}.`);
client.close();

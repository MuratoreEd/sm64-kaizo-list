// Removing and merging hacks, and reverting both, against a throwaway database with the real migrations.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createDb, type Db } from "../src/db/client";
import { deleteHack, mergeHack } from "../src/hacks";
import { revertEntry } from "../src/revert";

let dir: string;
let client: Client;
let db: Db;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "kaizo-hacks-"));
  client = createClient({ url: `file:${join(dir, "test.db").replaceAll("\\", "/")}` });
  db = createDb(client);
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
});

after(() => {
  client.close();
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows can hold the file a moment longer; it's in the temp folder either way.
  }
});

/** SRC (1) and TGT (2). Star 1 is only in SRC, 2 in both, 3 only in TGT (same name as 1), 4 is archived in SRC. */
async function reset() {
  await client.executeMultiple(`
    delete from audit_log; delete from submissions; delete from level_headers; delete from images; delete from star_hacks; delete from stars; delete from hacks; delete from users;
    insert into users (id, display_name, role) values (1, 'Mod', 'mod');
    insert into hacks (id, abbreviation, name, creators, url) values (1, 'SRC', 'Source', 'Someone', 'https://example.com/src'), (2, 'TGT', 'Target', null, null), (3, 'Other', null, null, null);
    insert into stars (id, slug, stage, name, archived_at) values (1, 'a', 'Pit|Fall', 'Reds', null), (2, 'b', 'Sky', 'Reds', null), (3, 'c', 'Pit|Fall', 'Reds', null), (4, 'd', 'Old', 'Star', '2026-01-01');
    insert into star_hacks (star_id, hack_id) values (1, 1), (2, 1), (2, 2), (3, 2), (4, 1);
    insert into images (id, key, content_type, bytes) values (1, 'one', 'image/webp', 1), (2, 'two', 'image/webp', 1), (3, 'three', 'image/webp', 1), (4, 'four', 'image/webp', 1);
    insert into level_headers (level, image_id) values ('pit|fall|1', 1), ('sky|1,2', 2), ('sky|2', 3), ('sky|11', 4);
    insert into submissions (id, user_id, status, hack_clear) values (1, 1, 'pending', '{"hackId":1,"videoUrls":["https://example.com"],"stars":[]}'), (2, 1, 'approved', '{"hackId":3,"videoUrls":["https://example.com"],"stars":[]}');
    insert into submissions (id, user_id, status, new_star) values (3, 1, 'pending', '{"stage":"New","name":"Star","tier":1,"hacks":["src","TGT"],"ownClear":true}');
  `);
}

const TABLES = {
  hacks: "select id, abbreviation, name, creators, url from hacks order by id",
  links: "select star_id, hack_id from star_hacks order by star_id, hack_id",
  headers: "select level, image_id from level_headers order by level",
  submissions: "select id, json_extract(hack_clear, '$.hackId') as hack, json_extract(new_star, '$.hacks') as hacks from submissions order by id",
};
async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const [k, q] of Object.entries(TABLES)) out[k] = (await client.execute(q)).rows.map((r) => Object.values(r));
  return out;
}
const lastEntry = async () => Number((await client.execute("select max(id) as id from audit_log")).rows[0]!.id);
const merge = (from: number, to: number) => db.transaction((tx) => mergeHack(tx, from, to, 1));
const remove = (id: number) => db.transaction((tx) => deleteHack(tx, id, 1));

test("merge moves everything over, and reverting puts it all back", async () => {
  await reset();
  const start = await snapshot();
  const result = await merge(1, 2);
  assert.deepEqual(result, { abbreviation: "TGT", movedStars: 2, duplicates: ["Pit|Fall – Reds"] });
  assert.deepEqual(await snapshot(), {
    hacks: [
      [2, "TGT", "Target", "Someone", "https://example.com/src"],
      [3, "Other", null, null, null],
    ],
    links: [[1, 2], [2, 2], [3, 2], [4, 2]],
    // The kept hack's own picture for "sky" wins; hack 11 isn't hack 1.
    headers: [["pit|fall|2", 1], ["sky|11", 4], ["sky|2", 3]],
    submissions: [[1, 2, null], [2, 3, null], [3, null, '["TGT"]']],
  });
  await revertEntry(db, await lastEntry(), 1);
  assert.deepEqual(await snapshot(), start);
});

test("reverting a merge is refused once a star has moved on, and changes nothing", async () => {
  await reset();
  await merge(1, 2);
  const entry = await lastEntry();
  await client.execute("update star_hacks set hack_id = 3 where star_id = 1");
  const state = await snapshot();
  await assert.rejects(revertEntry(db, entry, 1), /moved to another hack/);
  assert.deepEqual(await snapshot(), state);
});

test("reverting a merge is refused when the abbreviation is taken again", async () => {
  await reset();
  await merge(1, 2);
  const entry = await lastEntry();
  await client.execute("update hacks set abbreviation = 'src' where id = 3");
  await assert.rejects(revertEntry(db, entry, 1), /called SRC now/);
});

test("merging a hack into itself or a missing one is refused", async () => {
  await reset();
  await assert.rejects(merge(1, 1), /different hack/);
  await assert.rejects(merge(1, 99), /not found/);
});

test("a hack with listed stars can't be removed", async () => {
  await reset();
  const start = await snapshot();
  await assert.rejects(remove(1), /still has 2 stars/);
  assert.deepEqual(await snapshot(), start);
});

test("removing a hack with only archived stars, and reverting it", async () => {
  await reset();
  await client.execute("delete from star_hacks where hack_id = 1 and star_id in (1, 2)");
  const start = await snapshot();
  await remove(1);
  assert.deepEqual((await snapshot()).links, [[2, 2], [3, 2]]);
  await revertEntry(db, await lastEntry(), 1);
  assert.deepEqual(await snapshot(), start);
});

test("reverting a removal leaves alone a star given another hack since", async () => {
  await reset();
  await client.execute("delete from star_hacks where hack_id = 1 and star_id in (1, 2)");
  await remove(1);
  const entry = await lastEntry();
  await client.executeMultiple("update stars set archived_at = null where id = 4; insert into star_hacks values (4, 3);");
  await revertEntry(db, entry, 1);
  assert.deepEqual((await snapshot()).links, [[2, 2], [3, 2], [4, 3]]);
});

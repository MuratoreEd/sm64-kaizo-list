// Copies the live database into local.db, so you can work on the site with real data without
// spending the live database's reads. Reads every row once (about as many as a few dozen page views).
//
//   npm run db:pull
//
// Uses TURSO_DATABASE_URL from .env as the source. The old local.db is kept as local.db.bak.
// Login sessions aren't copied (log in again locally with the dev login).
//
// On a branch with migrations the live database hasn't had yet, local.db is built at the live
// database's version, filled, and then given the newer migrations, so they convert the copied data
// just as they will convert the live database when deployed.
import { createClient, type InValue } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadEnv } from "../src/load-env";

const LOCAL = "local.db";
const SKIP = new Set(["__drizzle_migrations", "sessions", "computed_cache"]);

const env = loadEnv();
if (env.TURSO_DATABASE_URL.startsWith("file:")) {
  console.error("TURSO_DATABASE_URL is a local file. Put the live database's URL and token in apps/api/.env.");
  process.exit(1);
}

const remote = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
for (const suffix of ["", "-wal", "-shm"]) {
  if (existsSync(LOCAL + suffix)) {
    rmSync(`${LOCAL}.bak${suffix}`, { force: true });
    renameSync(LOCAL + suffix, `${LOCAL}.bak${suffix}`);
  }
}
const local = createClient({ url: `file:${LOCAL}` });

// Which of this checkout's migrations the live database already has (drizzle records each by its
// journal timestamp). A folder holding only those builds local.db to match the live schema.
interface Journal { entries: { tag: string; when: number }[] }
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as Journal;
const liveAt = Number((await remote.execute("select max(created_at) as at from __drizzle_migrations")).rows[0]?.at ?? 0);
const newer = journal.entries.filter((e) => e.when > liveAt);
let liveFolder = "./drizzle";
if (newer.length) {
  liveFolder = mkdtempSync(join(tmpdir(), "kaizo-pull-"));
  cpSync("drizzle", liveFolder, { recursive: true });
  writeFileSync(join(liveFolder, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.when <= liveAt) }));
}

try {
  await migrate(drizzle(local), { migrationsFolder: liveFolder });
  await local.execute("PRAGMA foreign_keys = OFF");

  const tables = (await remote.execute("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like 'libsql_%'"))
    .rows.map((r) => String(r.name))
    .filter((t) => !SKIP.has(t));
  let total = 0;
  for (const table of tables) {
    const localCols = new Set((await local.execute(`pragma table_info("${table}")`)).rows.map((r) => String(r.name)));
    if (localCols.size === 0) {
      console.log(`  ${table}: not in the local schema, skipped`);
      continue;
    }
    const result = await remote.execute(`select * from "${table}"`);
    const cols = result.columns.filter((c) => localCols.has(c));
    const insert = `insert into "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) values (${cols.map(() => "?").join(", ")})`;
    const stmts = result.rows.map((row) => ({ sql: insert, args: cols.map((c) => row[c] as InValue) }));
    for (let i = 0; i < stmts.length; i += 500) await local.batch(stmts.slice(i, i + 500), "write");
    console.log(`  ${table}: ${stmts.length}`);
    total += stmts.length;
  }
  console.log(`Copied ${total} rows into ${LOCAL}${existsSync(`${LOCAL}.bak`) ? ` (old copy kept as ${LOCAL}.bak)` : ""}.`);
  if (newer.length) {
    await local.execute("PRAGMA foreign_keys = ON");
    await migrate(drizzle(local), { migrationsFolder: "./drizzle" });
    console.log(`Then applied migrations the live database doesn't have yet: ${newer.map((e) => e.tag).join(", ")}.`);
  }
  console.log("Uploaded images aren't copied, so header pictures won't show locally.");
} finally {
  local.close();
  remote.close();
  if (liveFolder !== "./drizzle") rmSync(liveFolder, { recursive: true, force: true });
}

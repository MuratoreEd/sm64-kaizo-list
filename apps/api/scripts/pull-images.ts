// Copies the live R2 image bucket into the local uploads folder, so pictures referenced by a pulled
// local.db (npm run db:pull) load in local development instead of 404ing.
//
//   npm run images:pull
//
// Needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET in apps/api/.env
// (a read-only token is enough; see docs/DEPLOYING.md → "Header images"). Only downloads files that
// are missing locally or a different size, so running it again is quick. Never writes to the bucket.
import { AwsClient } from "aws4fetch";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { loadEnv } from "../src/load-env";

const env = loadEnv();
const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = env;
if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
  console.error("Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET in apps/api/.env (see docs/DEPLOYING.md).");
  process.exit(1);
}

const root = resolve(env.IMAGES_DIR ?? "uploads");
const aws = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const base = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}`;

const unescape = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Every object in the bucket, through the S3 ListObjectsV2 API (1000 per page). */
async function listAll(): Promise<{ key: string; size: number }[]> {
  const out: { key: string; size: number }[] = [];
  let token: string | undefined;
  do {
    const q = new URLSearchParams({ "list-type": "2", "max-keys": "1000" });
    if (token) q.set("continuation-token", token);
    const res = await aws.fetch(`${base}?${q}`);
    if (!res.ok) throw new Error(`Listing the bucket failed: ${res.status} ${await res.text()}`);
    const xml = await res.text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = unescape(/<Key>([\s\S]*?)<\/Key>/.exec(m[1]!)?.[1] ?? "");
      const size = Number(/<Size>(\d+)<\/Size>/.exec(m[1]!)?.[1] ?? -1);
      if (key) out.push({ key, size });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml)
      ? unescape(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "")
      : undefined;
  } while (token);
  return out;
}

function pathFor(key: string) {
  const p = resolve(join(root, key));
  if (!p.startsWith(root)) throw new Error(`Skipping a key outside the uploads folder: ${key}`);
  return p;
}

async function localSize(p: string) {
  try {
    return (await stat(p)).size;
  } catch {
    return -1;
  }
}

const objects = await listAll();
const todo: { key: string; path: string }[] = [];
for (const o of objects) {
  const path = pathFor(o.key);
  if ((await localSize(path)) !== o.size) todo.push({ key: o.key, path });
}
console.log(`${objects.length} images in ${R2_BUCKET}; ${todo.length} to download into ${root}`);

let done = 0, failed = 0;
async function worker() {
  for (let item = todo.shift(); item; item = todo.shift()) {
    const res = await aws.fetch(`${base}/${item.key.split("/").map(encodeURIComponent).join("/")}`);
    if (!res.ok) {
      failed++;
      console.warn(`  ${item.key}: ${res.status}`);
      continue;
    }
    await mkdir(dirname(item.path), { recursive: true });
    await writeFile(item.path, new Uint8Array(await res.arrayBuffer()));
    done++;
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`Downloaded ${done}${failed ? `, ${failed} failed` : ""}.`);
if (failed) process.exitCode = 1;

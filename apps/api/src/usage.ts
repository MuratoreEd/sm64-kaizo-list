// How close the site is to its free-tier limits, for the admin usage page.
//   Turso:      the Platform API's organization usage (current billing cycle)
//   Cloudflare: the GraphQL Analytics API (Workers requests today, R2 storage and operations this month)
// Neither API says what the plan allows, so the free-tier limits live here. Change them after upgrading a plan.
import type { UsageMeter, UsageReport, UsageService } from "@kaizo/shared";
import type { Env } from "./env";
import type { R2BucketLike } from "./images/store";

const GB = 1000 ** 3;

export const LIMITS = {
  turso: { storageBytes: 5 * GB, rowsRead: 500_000_000, rowsWritten: 10_000_000, databases: 100, bytesSynced: 3 * GB },
  workers: { requestsPerDay: 100_000 },
  r2: { storageBytes: 10 * GB, classA: 1_000_000, classB: 10_000_000 },
};

/** Reports are kept this long per Worker instance, so reloading the page doesn't hit the APIs each time. */
const TTL_MS = 10 * 60 * 1000;
let saved: { at: number; report: UsageReport } | null = null;

export async function usageReport(env: Env, refresh = false): Promise<UsageReport> {
  if (!refresh && saved && Date.now() - saved.at < TTL_MS) return saved.report;
  const services = await Promise.all([settle("Turso", () => tursoUsage(env)), ...cloudflareUsage(env)]);
  const report = { checkedAt: new Date().toISOString(), services };
  saved = { at: Date.now(), report };
  return report;
}

/** Turns a thrown error into an "error" service, so one broken provider doesn't hide the others. */
async function settle(name: string, run: () => Promise<UsageService>): Promise<UsageService> {
  try {
    return await run();
  } catch (err) {
    console.error(`usage: ${name}`, err);
    return { name, status: "error", message: err instanceof Error ? err.message : String(err), meters: [] };
  }
}

const unconfigured = (name: string, secrets: string[]): UsageService => ({
  name,
  status: "unconfigured",
  message: `Set ${secrets.join(" and ")} (see docs/DEPLOYING.md → "Usage dashboard").`,
  meters: [],
});

// ---------- Turso ----------

interface TursoUsage {
  organization: {
    usage: { rows_read: number; rows_written: number; databases: number; storage_bytes: number; bytes_synced: number };
  };
}

async function tursoUsage(env: Env): Promise<UsageService> {
  if (!env.TURSO_PLATFORM_TOKEN || !env.TURSO_ORG) return unconfigured("Turso", ["TURSO_PLATFORM_TOKEN", "TURSO_ORG"]);
  const res = await fetch(`https://api.turso.tech/v1/organizations/${encodeURIComponent(env.TURSO_ORG)}/usage`, {
    headers: { Authorization: `Bearer ${env.TURSO_PLATFORM_TOKEN}` },
  });
  if (!res.ok) throw new Error(`Turso API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const u = ((await res.json()) as TursoUsage).organization.usage;
  const l = LIMITS.turso;
  return {
    name: "Turso",
    status: "ok",
    meters: [
      { label: "Storage", used: u.storage_bytes, limit: l.storageBytes, unit: "bytes", period: "now" },
      { label: "Rows read", used: u.rows_read, limit: l.rowsRead, unit: "count", period: "month", note: "Billing cycle" },
      { label: "Rows written", used: u.rows_written, limit: l.rowsWritten, unit: "count", period: "month", note: "Billing cycle" },
      { label: "Syncs", used: u.bytes_synced, limit: l.bytesSynced, unit: "bytes", period: "month", note: "Embedded replicas only" },
      { label: "Databases", used: u.databases, limit: l.databases, unit: "count", period: "now" },
    ],
  };
}

// ---------- Cloudflare ----------

// R2 bills operations in two classes; a few are free. https://developers.cloudflare.com/r2/pricing/
const R2_FREE = new Set(["DeleteObject", "DeleteBucket", "AbortMultipartUpload"]);
const R2_CLASS_B = new Set([
  "HeadBucket",
  "HeadObject",
  "GetObject",
  "UsageSummary",
  "GetBucketEncryption",
  "GetBucketLocation",
  "GetBucketCors",
  "GetBucketLifecycleConfiguration",
]);

const QUERY = `
query Usage($account: string!, $dayStart: string!, $monthStart: string!, $storageStart: string!, $now: string!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      workers: workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $dayStart, datetime_leq: $now }) {
        sum { requests errors }
      }
      r2Storage: r2StorageAdaptiveGroups(limit: 1000, filter: { datetime_geq: $storageStart, datetime_leq: $now }, orderBy: [datetime_DESC]) {
        max { payloadSize metadataSize objectCount }
        dimensions { bucketName datetime }
      }
      r2Ops: r2OperationsAdaptiveGroups(limit: 10000, filter: { datetime_geq: $monthStart, datetime_leq: $now }) {
        sum { requests }
        dimensions { actionType }
      }
    }
  }
}`;

interface CfAccount {
  workers: { sum: { requests: number; errors: number } }[];
  r2Storage: { max: { payloadSize: number; metadataSize: number; objectCount: number }; dimensions: { bucketName: string; datetime: string } }[];
  r2Ops: { sum: { requests: number }; dimensions: { actionType: string } }[];
}

/** Workers and R2 come from one GraphQL call but show as two services. */
function cloudflareUsage(env: Env): Promise<UsageService>[] {
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) {
    const missing = unconfigured("", ["CF_ANALYTICS_TOKEN", "CF_ACCOUNT_ID"]);
    return [Promise.resolve({ ...missing, name: "Cloudflare Workers" }), Promise.resolve({ ...missing, name: "Cloudflare R2" })];
  }
  const account = fetchCloudflare(env.CF_ANALYTICS_TOKEN, env.CF_ACCOUNT_ID);
  const stored = env.IMAGES?.list
    ? bucketSize(env.IMAGES).catch((err) => (console.error("usage: listing the images bucket", err), null))
    : Promise.resolve(null);
  return [
    settle("Cloudflare Workers", async () => workersService(await account)),
    settle("Cloudflare R2", async () => r2Service(await account, await stored)),
  ];
}

async function fetchCloudflare(token: string, accountId: string): Promise<CfAccount> {
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const storageStart = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        account: accountId,
        dayStart: dayStart.toISOString(),
        monthStart: monthStart.toISOString(),
        storageStart: storageStart.toISOString(),
        now: now.toISOString(),
      },
    }),
  });
  if (!res.ok) throw new Error(`Cloudflare API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { data?: { viewer: { accounts: CfAccount[] } }; errors?: { message: string }[] | null };
  if (body.errors?.length) throw new Error(`Cloudflare API: ${body.errors.map((e) => e.message).join("; ")}`);
  const acct = body.data?.viewer.accounts[0];
  if (!acct) throw new Error("Cloudflare API: account not found (check CF_ACCOUNT_ID and the token's account)");
  return acct;
}

function workersService(acct: CfAccount): UsageService {
  const requests = acct.workers.reduce((n, g) => n + g.sum.requests, 0);
  const errors = acct.workers.reduce((n, g) => n + g.sum.errors, 0);
  return {
    name: "Cloudflare Workers",
    status: "ok",
    meters: [
      { label: "Requests today", used: requests, limit: LIMITS.workers.requestsPerDay, unit: "count", period: "day", note: "All Workers on the account; resets 00:00 UTC" },
      { label: "Errors today", used: errors, limit: null, unit: "count", period: "day", note: "Includes requests that hit the CPU limit" },
    ],
  };
}

/**
 * Adds up the images bucket by listing it. Cloudflare's storage analytics lag (a new bucket can read 0 B
 * for days), so the bucket itself is the better source. One Class A operation per 1000 objects.
 */
async function bucketSize(bucket: R2BucketLike): Promise<{ bytes: number; objects: number }> {
  let bytes = 0;
  let objects = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list!({ cursor, limit: 1000 });
    for (const o of page.objects) bytes += o.size;
    objects += page.objects.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { bytes, objects };
}

function r2Service(acct: CfAccount, stored: { bytes: number; objects: number } | null): UsageService {
  // Newest storage sample per bucket (rows are newest first), summed over buckets.
  const latest = new Map<string, CfAccount["r2Storage"][number]["max"]>();
  for (const g of acct.r2Storage) if (!latest.has(g.dimensions.bucketName)) latest.set(g.dimensions.bucketName, g.max);
  let bytes = 0;
  let objects = 0;
  for (const m of latest.values()) {
    bytes += m.payloadSize + m.metadataSize;
    objects += m.objectCount;
  }
  let classA = 0;
  let classB = 0;
  for (const g of acct.r2Ops) {
    const action = g.dimensions.actionType;
    if (R2_FREE.has(action)) continue;
    if (R2_CLASS_B.has(action)) classB += g.sum.requests;
    else classA += g.sum.requests;
  }
  // Prefer the listed size; analytics cover every bucket on the account but lag behind.
  const storage = stored && stored.bytes >= bytes ? { ...stored, from: "images bucket" } : { bytes, objects, from: "Cloudflare analytics" };
  const l = LIMITS.r2;
  return {
    name: "Cloudflare R2",
    status: "ok",
    meters: [
      {
        label: "Storage",
        used: storage.bytes,
        limit: l.storageBytes,
        unit: "bytes",
        period: "now",
        note: `${storage.objects.toLocaleString("en")} objects · from ${storage.from}`,
      },
      { label: "Class A operations (writes, lists)", used: classA, limit: l.classA, unit: "count", period: "month", note: "Since the 1st (UTC)" },
      { label: "Class B operations (reads)", used: classB, limit: l.classB, unit: "count", period: "month", note: "Since the 1st (UTC)" },
    ],
  };
}

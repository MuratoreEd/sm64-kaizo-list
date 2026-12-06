import { asc, desc, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { stars } from "../../db/schema";
import { fail } from "../../http";

/** A transaction or the db itself. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0] | Db;

// ---------- input validation ----------

type Body = Record<string, unknown>;

export function text(body: Body, key: string, opts: { max: number; required?: boolean }): string | null {
  const v = body[key];
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
    if (opts.required) fail(400, `${key} is required`);
    return null;
  }
  if (typeof v !== "string") fail(400, `${key} must be text`);
  const s = v.trim();
  if (s.length > opts.max) fail(400, `${key} is too long (max ${opts.max})`);
  return s;
}

export function url(body: Body, key: string): string | null {
  const s = text(body, key, { max: 500 });
  if (s === null) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    fail(400, `${key} must be a link`);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") fail(400, `${key} must be an http(s) link`);
  return u.toString();
}

export function tier(body: Body, key = "tier"): number | null {
  const v = body[key];
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 20) fail(400, "Tier must be a number from 0 to 20");
  return Math.round(n * 100) / 100;
}

export function date(body: Body, key: string): string | null {
  const s = text(body, key, { max: 10 });
  if (s === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) fail(400, `${key} must be a date like 2025-03-01`);
  return s;
}

export function id(body: Body, key: string): number {
  const n = Number(body[key]);
  if (!Number.isInteger(n) || n <= 0) fail(400, `${key} is required`);
  return n;
}

/** Only the fields whose values actually change, as { before, after }. */
export function diff<T extends Record<string, unknown>>(current: T, patch: Partial<T>) {
  const before: Partial<T> = {};
  const after: Partial<T> = {};
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (patch[key] === undefined) continue;
    if (JSON.stringify(current[key]) !== JSON.stringify(patch[key])) {
      before[key] = current[key];
      after[key] = patch[key];
    }
  }
  return { before, after, changed: Object.keys(after).length > 0 };
}

// ---------- list order ----------

/** Recomputes `position` 1..n for active stars: tier high→low (no tier last), then sort_key, then id. */
export async function renumber(tx: Tx) {
  const rows = await tx
    .select({ id: stars.id, position: stars.position })
    .from(stars)
    .where(isNull(stars.archivedAt))
    .orderBy(desc(stars.tier), asc(stars.sortKey), asc(stars.id));
  const changed = rows.map((r, i) => ({ id: r.id, position: i + 1, old: r.position })).filter((r) => r.position !== r.old);
  if (!changed.length) return;
  const cases = sql.join(
    changed.map((r) => sql`when ${r.id} then ${r.position}`),
    sql` `,
  );
  await tx
    .update(stars)
    .set({ position: sql`case ${stars.id} ${cases} end`, updatedAt: sql`(CURRENT_TIMESTAMP)` })
    .where(inArray(stars.id, changed.map((r) => r.id)));
}

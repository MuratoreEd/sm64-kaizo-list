import { MIN_TIER } from "@kaizo/shared";
import type { Db } from "../../db/client";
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

/** A tier: a whole number from 1 up. The top is open, but not unlimited. */
export function tier(body: Body, key = "tier"): number {
  const v = body[key];
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < MIN_TIER || n > 99) fail(400, "Tier must be a whole number from 1 up");
  return n;
}

export function bool(body: Body, key: string): boolean {
  const v = body[key];
  if (typeof v !== "boolean") fail(400, `${key} must be true or false`);
  return v;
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

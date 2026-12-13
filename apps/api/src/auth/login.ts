import type { IdentityProvider } from "@kaizo/shared";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { users } from "../db/schema";
import { fail } from "../http";
import { isAllowedOrigin } from "../origins";

/** The site origin in `value` (a URL or an Origin header), if it's one we serve; 400 otherwise. */
export function checkOrigin(c: Context<AppEnv>, value: string | undefined): string {
  let origin: string;
  try {
    origin = new URL(value ?? "").origin;
  } catch {
    fail(400, "Missing or invalid redirect");
  }
  if (!isAllowedOrigin(c.env, origin)) fail(400, "Redirect origin not allowed");
  return origin;
}

function isConfiguredAdmin(c: Context<AppEnv>, provider: IdentityProvider, providerUserId: string) {
  return (c.env.ADMINS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .includes(`${provider}:${providerUserId}`.toLowerCase());
}

/** Makes the account admin if this login is listed in ADMINS. */
export async function promoteIfConfiguredAdmin(c: Context<AppEnv>, userId: number, provider: IdentityProvider, providerUserId: string) {
  if (!isConfiguredAdmin(c, provider, providerUserId)) return;
  const db = c.var.db;
  const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
  if (u && u.role !== "admin") {
    await db.update(users).set({ role: "admin" }).where(eq(users.id, userId));
    await logAction(db, null, "role.set", { type: "user", id: userId }, { role: u.role }, { role: "admin", via: "ADMINS" });
  }
}

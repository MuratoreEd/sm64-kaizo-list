import { FEATURES, hasRole, type Feature, type Role } from "@kaizo/shared";
import { and, eq, gt } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../app";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";
import { fail, isoIn, nowIso } from "../http";
import { randomToken, sha256Hex } from "./crypto";

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const TOUCH_MS = 60 * 60 * 1000;

export interface SessionUser {
  id: number;
  displayName: string;
  role: Role;
  playerId: number | null;
  sessionId: number;
}

/** Creates a session and returns the raw bearer token (only its hash is stored). */
export async function createSession(db: Db, userId: number): Promise<string> {
  const token = randomToken();
  await db.insert(sessions).values({ userId, tokenHash: await sha256Hex(token), expiresAt: isoIn(SESSION_MS) });
  return token;
}

/** Sets c.var.user from an `Authorization: Bearer <token>` header (or null). */
export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  c.set("user", null);
  const header = c.req.header("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (token) {
    const db = c.var.db;
    const [row] = await db
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, await sha256Hex(token)), gt(sessions.expiresAt, nowIso())))
      .limit(1);
    if (row) {
      c.set("user", {
        id: row.user.id,
        displayName: row.user.displayName,
        role: row.user.role,
        playerId: row.user.playerId,
        sessionId: row.session.id,
      });
      const last = row.session.lastUsedAt ? Date.parse(row.session.lastUsedAt) : 0;
      if (Date.now() - last > TOUCH_MS) {
        await db.update(sessions).set({ lastUsedAt: nowIso() }).where(eq(sessions.id, row.session.id));
      }
    }
  }
  await next();
});

/** The logged-in user, or 401. */
export function requireUser(user: SessionUser | null): SessionUser {
  if (!user) fail(401, "Log in first");
  return user;
}

/** Route guard: 401 if logged out, 403 if the role is too low. */
export const requireRole = (role: Role) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = requireUser(c.var.user);
    if (!hasRole(user.role, role)) fail(403, `Requires ${role} role`);
    await next();
  });

/** Route guard for a feature that may still be in beta (FEATURES in shared). */
export const requireFeature = (feature: Feature) => {
  const audience = FEATURES[feature];
  return audience === "everyone" ? createMiddleware<AppEnv>((_c, next) => next()) : requireRole(audience);
};

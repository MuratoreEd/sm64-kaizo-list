import type { IdentityProvider, Me } from "@kaizo/shared";
import { and, count, eq, lt } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { randomToken } from "../auth/crypto";
import { PROVIDERS, exchangeCode, isProvider, type ProviderProfile } from "../auth/providers";
import { createSession, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { authStates, claimRequests, players, sessions, userIdentities, users } from "../db/schema";
import { fail, isoIn, jsonBody, nowIso } from "../http";
import { isAllowedOrigin } from "../origins";

const STATE_MS = 10 * 60 * 1000;

const apiOrigin = (c: Context<AppEnv>) => (c.env.API_ORIGIN || new URL(c.req.url).origin).replace(/\/$/, "");
const callbackUrl = (c: Context<AppEnv>, provider: string) => `${apiOrigin(c)}/auth/${provider}/callback`;

/** Back to the site's /auth/callback with the result in the URL fragment (never sent to servers). */
function toSite(c: Context<AppEnv>, origin: string, params: Record<string, string>) {
  return c.redirect(`${origin}/auth/callback#${new URLSearchParams(params)}`, 302);
}

function checkOrigin(c: Context<AppEnv>, value: string | undefined): string {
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
    .map((s) => s.trim())
    .includes(`${provider}:${providerUserId}`);
}

/** Finds or creates the account for a provider login. */
async function upsertUserForLogin(db: Db, provider: IdentityProvider, profile: ProviderProfile): Promise<number> {
  const [existing] = await db
    .select()
    .from(userIdentities)
    .where(and(eq(userIdentities.provider, provider), eq(userIdentities.providerUserId, profile.id)))
    .limit(1);
  if (existing) {
    await db.update(userIdentities).set({ providerUsername: profile.username }).where(eq(userIdentities.id, existing.id));
    return existing.userId;
  }
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ displayName: profile.displayName.slice(0, 40), avatarUrl: profile.avatarUrl })
      .returning({ id: users.id });
    await tx.insert(userIdentities).values({ userId: user!.id, provider, providerUserId: profile.id, providerUsername: profile.username });
    return user!.id;
  });
}

async function promoteIfConfiguredAdmin(c: Context<AppEnv>, userId: number, provider: IdentityProvider, providerUserId: string) {
  if (!isConfiguredAdmin(c, provider, providerUserId)) return;
  const db = c.var.db;
  const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
  if (u && u.role !== "admin") {
    await db.update(users).set({ role: "admin" }).where(eq(users.id, userId));
    await logAction(db, null, "role.set", { type: "user", id: userId }, { role: u.role }, { role: "admin", via: "ADMINS" });
  }
}

export async function loadMe(db: Db, userId: number): Promise<Me | null> {
  const [row] = await db
    .select({ user: users, player: players })
    .from(users)
    .leftJoin(players, eq(users.playerId, players.id))
    .where(eq(users.id, userId));
  if (!row) return null;
  const [identities, [claim]] = await Promise.all([
    db.select().from(userIdentities).where(eq(userIdentities.userId, userId)),
    db
      .select({ claim: claimRequests, player: players })
      .from(claimRequests)
      .innerJoin(players, eq(claimRequests.playerId, players.id))
      .where(and(eq(claimRequests.userId, userId), eq(claimRequests.status, "pending")))
      .limit(1),
  ]);
  const toPlayer = (p: typeof players.$inferSelect) => ({ id: p.id, slug: p.slug, displayName: p.displayName, country: p.country });
  return {
    id: row.user.id,
    displayName: row.user.displayName,
    avatarUrl: row.user.avatarUrl,
    role: row.user.role,
    player: row.player ? toPlayer(row.player) : null,
    banned: !!row.player?.bannedAt,
    identities: identities.map((i) => ({ provider: i.provider, username: i.providerUsername, linkedAt: i.linkedAt })),
    pendingClaim: claim
      ? {
          id: claim.claim.id,
          status: claim.claim.status,
          note: claim.claim.note,
          createdAt: claim.claim.createdAt,
          decidedAt: claim.claim.decidedAt,
          player: toPlayer(claim.player),
        }
      : null,
  };
}

export const authRoute = new Hono<AppEnv>()
  /** Which login buttons to show. */
  .get("/providers", (c) =>
    c.json({
      providers: (Object.keys(PROVIDERS) as IdentityProvider[]).filter((p) => PROVIDERS[p].credentials(c.env)),
      devLogin: c.env.ALLOW_DEV_LOGIN === "true",
    }),
  )

  .get("/me", async (c) => {
    const me = await loadMe(c.var.db, requireUser(c.var.user).id);
    if (!me) fail(401, "Account not found");
    return c.json(me);
  })

  .patch("/me", async (c) => {
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    const name = typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (name.length < 1 || name.length > 40) fail(400, "Display name must be 1–40 characters");
    await c.var.db.update(users).set({ displayName: name }).where(eq(users.id, user.id));
    return c.json(await loadMe(c.var.db, user.id));
  })

  .delete("/session", async (c) => {
    const user = requireUser(c.var.user);
    await c.var.db.delete(sessions).where(eq(sessions.id, user.sessionId));
    return c.body(null, 204);
  })

  /** One-time ticket so a top-level navigation can link another login to this account. */
  .post("/link-ticket", async (c) => {
    const user = requireUser(c.var.user);
    const ticket = randomToken();
    await c.var.db.insert(authStates).values({ state: ticket, kind: "link-ticket", linkUserId: user.id, expiresAt: isoIn(STATE_MS) });
    return c.json({ ticket });
  })

  .delete("/identities/:provider", async (c) => {
    const user = requireUser(c.var.user);
    const provider = c.req.param("provider");
    if (!isProvider(provider)) fail(404, "Unknown provider");
    const db = c.var.db;
    const [{ n }] = (await db.select({ n: count() }).from(userIdentities).where(eq(userIdentities.userId, user.id))) as [{ n: number }];
    if (n <= 1) fail(400, "You can't remove your only login");
    await db.delete(userIdentities).where(and(eq(userIdentities.userId, user.id), eq(userIdentities.provider, provider)));
    return c.json(await loadMe(db, user.id));
  })

  /** Local testing only: log in as a fake user without OAuth. */
  .get("/dev", async (c) => {
    if (c.env.ALLOW_DEV_LOGIN !== "true") fail(404, "Not found");
    const name = (c.req.query("name") ?? "dev").slice(0, 40);
    const role = c.req.query("role");
    const redirect = c.req.query("redirect");
    const origin = redirect ? checkOrigin(c, redirect) : null; // validate before creating anything
    const db = c.var.db;
    const userId = await upsertUserForLogin(db, "discord", { id: `dev-${name}`, username: name, displayName: name, avatarUrl: null });
    if (role === "user" || role === "mod" || role === "admin") await db.update(users).set({ role }).where(eq(users.id, userId));
    const token = await createSession(db, userId);
    return origin ? toSite(c, origin, { token }) : c.json({ token });
  })

  .get("/:provider/start", async (c) => {
    const providerName = c.req.param("provider");
    if (!isProvider(providerName)) fail(404, "Unknown provider");
    const provider = PROVIDERS[providerName];
    const creds = provider.credentials(c.env);
    if (!creds) fail(503, `${provider.label} login isn't configured`);
    const origin = checkOrigin(c, c.req.query("redirect"));
    const db = c.var.db;

    await db.delete(authStates).where(lt(authStates.expiresAt, nowIso())); // tidy expired rows

    let linkUserId: number | null = null;
    const ticket = c.req.query("ticket");
    if (ticket) {
      const [t] = await db.select().from(authStates).where(and(eq(authStates.state, ticket), eq(authStates.kind, "link-ticket")));
      if (!t) return toSite(c, origin, { error: "Link request expired, try again" });
      await db.delete(authStates).where(eq(authStates.state, ticket));
      linkUserId = t.linkUserId;
    }

    const state = randomToken();
    await db.insert(authStates).values({ state, kind: "login", provider: providerName, redirect: origin, linkUserId, expiresAt: isoIn(STATE_MS) });
    return c.redirect(provider.authorizeUrl(creds.id, callbackUrl(c, providerName), state), 302);
  })

  .get("/:provider/callback", async (c) => {
    const providerName = c.req.param("provider");
    if (!isProvider(providerName)) fail(404, "Unknown provider");
    const provider = PROVIDERS[providerName];
    const creds = provider.credentials(c.env);
    if (!creds) fail(503, `${provider.label} login isn't configured`);
    const db = c.var.db;

    const stateParam = c.req.query("state") ?? "";
    const [state] = await db
      .select()
      .from(authStates)
      .where(and(eq(authStates.state, stateParam), eq(authStates.kind, "login"), eq(authStates.provider, providerName)));
    if (!state || state.expiresAt < nowIso() || !state.redirect) fail(400, "Login session expired. Go back to the site and try again.");
    await db.delete(authStates).where(eq(authStates.state, stateParam));
    const origin = state.redirect;

    const code = c.req.query("code");
    if (!code) return toSite(c, origin, { error: c.req.query("error") === "access_denied" ? "Login cancelled" : "Login failed" });

    let profile: ProviderProfile;
    try {
      profile = await provider.profile(await exchangeCode(provider, creds, code, callbackUrl(c, providerName)));
    } catch (err) {
      console.error(err);
      return toSite(c, origin, { error: `${provider.label} login failed` });
    }

    if (state.linkUserId) {
      const [existing] = await db
        .select()
        .from(userIdentities)
        .where(and(eq(userIdentities.provider, providerName), eq(userIdentities.providerUserId, profile.id)));
      if (existing && existing.userId !== state.linkUserId) {
        return toSite(c, origin, { error: `That ${provider.label} account is already used by a different account here` });
      }
      if (!existing) {
        await db.delete(userIdentities).where(and(eq(userIdentities.userId, state.linkUserId), eq(userIdentities.provider, providerName)));
        await db.insert(userIdentities).values({
          userId: state.linkUserId,
          provider: providerName,
          providerUserId: profile.id,
          providerUsername: profile.username,
        });
      }
      await promoteIfConfiguredAdmin(c, state.linkUserId, providerName, profile.id);
      return toSite(c, origin, { linked: providerName });
    }

    const userId = await upsertUserForLogin(db, providerName, profile);
    await promoteIfConfiguredAdmin(c, userId, providerName, profile.id);
    return toSite(c, origin, { token: await createSession(db, userId) });
  });

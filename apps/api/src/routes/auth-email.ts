// Email + password logins. A new address is only saved once its owner opens the link we email them:
// until then the signup waits in auth_states. Every emailed link carries a random token; only its
// SHA-256 is stored, and it works once.
import { and, desc, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../app";
import { randomToken, sha256Hex } from "../auth/crypto";
import { checkOrigin, promoteIfConfiguredAdmin } from "../auth/login";
import { fakeVerify, hashPassword, passwordProblem, verifyPassword } from "../auth/password";
import { createSession, requireUser } from "../auth/session";
import { authStates, sessions, userIdentities, users } from "../db/schema";
import { sendEmail } from "../email";
import { fail, isoIn, jsonBody, nowIso } from "../http";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const VERIFY_MS = 24 * HOUR;
const RESET_MS = HOUR;
/** At most one email per address per this long, and at most EMAILS_PER_DAY a day. */
const EMAIL_GAP_MS = MINUTE;
const EMAILS_PER_DAY = 5;

type Ctx = Context<AppEnv>;
type EmailKind = "signup" | "link-email" | "reset-password";

function readEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Enter a valid email address");
  return email;
}

function readNewPassword(value: unknown): string {
  const problem = passwordProblem(value);
  if (problem) fail(400, problem);
  return value as string;
}

/** Cloudflare's tighter per-key limit (wrangler.toml AUTH_LIMITER). Not enforced under Node. */
async function limit(c: Ctx, key: string) {
  if (c.env.AUTH_LIMITER && !(await c.env.AUTH_LIMITER.limit({ key })).success) {
    fail(429, "Too many tries. Wait a minute and try again.");
  }
}

const limitByAddress = (c: Ctx) => limit(c, `ip:${c.req.header("cf-connecting-ip") ?? "unknown"}`);

/** Whether another email may go to this address now: "ok", or why not. */
async function emailBudget(c: Ctx, email: string): Promise<"ok" | "wait" | "full"> {
  const recent = await c.var.db
    .select({ createdAt: authStates.createdAt })
    .from(authStates)
    .where(and(eq(authStates.email, email), gt(authStates.createdAt, isoIn(-24 * HOUR))));
  if (recent.some((r) => r.createdAt! > isoIn(-EMAIL_GAP_MS))) return "wait";
  return recent.length >= EMAILS_PER_DAY ? "full" : "ok";
}

function requireBudget(budget: "ok" | "wait" | "full") {
  if (budget === "wait") fail(429, "We just sent an email to that address. Give it a minute to arrive before asking for another.");
  if (budget === "full") fail(429, "We've sent that address too many emails today. Try again tomorrow.");
}

/** Saves a one-time token for an emailed link and returns the link. */
async function makeLink(
  c: Ctx,
  origin: string,
  kind: EmailKind,
  fields: { email: string; linkUserId?: number; data?: object },
): Promise<string> {
  const db = c.var.db;
  await db.delete(authStates).where(lt(authStates.expiresAt, nowIso())); // tidy expired rows
  const token = randomToken();
  await db.insert(authStates).values({
    state: await sha256Hex(token),
    kind,
    email: fields.email,
    linkUserId: fields.linkUserId ?? null,
    data: fields.data ? JSON.stringify(fields.data) : null,
    redirect: origin,
    createdAt: nowIso(),
    expiresAt: isoIn(kind === "reset-password" ? RESET_MS : VERIFY_MS),
  });
  return `${origin}/auth/email#${kind === "reset-password" ? "reset" : "verify"}=${token}`;
}

/** Takes (and uses up) the token from an emailed link, or fails if it's unknown or expired. */
async function takeToken(c: Ctx, token: unknown, kinds: EmailKind[]) {
  if (typeof token !== "string" || !token) fail(400, "Missing link token");
  const db = c.var.db;
  const hash = await sha256Hex(token);
  const [row] = await db
    .select()
    .from(authStates)
    .where(and(eq(authStates.state, hash), inArray(authStates.kind, kinds)));
  if (!row || row.expiresAt < nowIso()) fail(400, "That link has expired or was already used. Ask for a new one.");
  await db.delete(authStates).where(eq(authStates.state, hash));
  return row;
}

const findEmailLogin = async (c: Ctx, email: string) =>
  (await c.var.db
    .select()
    .from(userIdentities)
    .where(and(eq(userIdentities.provider, "email"), eq(userIdentities.providerUserId, email)))
    .limit(1))[0];

async function sendResetLink(c: Ctx, origin: string, email: string, userId: number, intro: string) {
  const link = await makeLink(c, origin, "reset-password", { email, linkUserId: userId });
  await sendEmail(c.env, {
    to: email,
    subject: "Reset your Kaizo64 password",
    text:
      `${intro}\n\nTo choose a new password, open this link (it works for 1 hour):\n\n${link}\n\n` +
      `If you didn't ask for this, ignore this email. Your password stays the same.\n`,
  });
}

export const emailAuthRoute = new Hono<AppEnv>()
  /** Step 1 of signing up: emails a link that creates the account when opened. */
  .post("/signup", async (c) => {
    const body = await jsonBody(c);
    const origin = checkOrigin(c, c.req.header("Origin"));
    const email = readEmail(body.email);
    const password = readNewPassword(body.password);
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (displayName.length < 1 || displayName.length > 40) fail(400, "Display name must be 1–40 characters");
    await limitByAddress(c);
    requireBudget(await emailBudget(c, email));

    // Already registered: tell the owner instead, so this form can't be used to find out who has an account.
    const existing = await findEmailLogin(c, email);
    if (existing) {
      await sendResetLink(
        c,
        origin,
        email,
        existing.userId,
        `Someone tried to make a new Kaizo64 account with this email, but it already has one. ` +
          `If that was you, log in at ${origin}/login instead. Forgot your password? Read on.`,
      );
      return c.json({ sent: true });
    }

    const link = await makeLink(c, origin, "signup", { email, data: { passwordHash: await hashPassword(password), displayName } });
    await sendEmail(c.env, {
      to: email,
      subject: "Confirm your email for Kaizo64",
      text:
        `Hi ${displayName},\n\nOpen this link to confirm your email and finish making your Kaizo64 account ` +
        `(it works for 24 hours):\n\n${link}\n\nIf you didn't sign up, ignore this email and no account will be made.\n`,
    });
    return c.json({ sent: true });
  })

  /** Adds an email login to the logged-in account (or changes its address), once the new address is confirmed. */
  .post("/link", async (c) => {
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    const origin = checkOrigin(c, c.req.header("Origin"));
    const email = readEmail(body.email);
    const password = readNewPassword(body.password);
    await limitByAddress(c);
    const existing = await findEmailLogin(c, email);
    if (existing?.userId === user.id) fail(409, "That's already your email login");
    if (existing) fail(409, "That email is already used by a different account");
    requireBudget(await emailBudget(c, email));

    const link = await makeLink(c, origin, "link-email", { email, linkUserId: user.id, data: { passwordHash: await hashPassword(password) } });
    await sendEmail(c.env, {
      to: email,
      subject: "Confirm your email for Kaizo64",
      text:
        `Hi ${user.displayName},\n\nOpen this link to confirm this email and use it to log in to your Kaizo64 account ` +
        `(it works for 24 hours):\n\n${link}\n\nIf you didn't ask for this, ignore this email.\n`,
    });
    return c.json({ sent: true });
  })

  /** Step 2: the link from a confirmation email. Signups get logged in; links report back. */
  .post("/verify", async (c) => {
    const body = await jsonBody(c);
    const row = await takeToken(c, body.token, ["signup", "link-email"]);
    const email = row.email!;
    const data = JSON.parse(row.data ?? "{}") as { passwordHash: string; displayName?: string };
    const db = c.var.db;
    const existing = await findEmailLogin(c, email);

    if (row.kind === "link-email") {
      const userId = row.linkUserId!;
      if (existing && existing.userId !== userId) fail(409, "That email is already used by a different account");
      if (!existing) {
        await db.batch([
          db.delete(userIdentities).where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, "email"))),
          db.insert(userIdentities).values({ userId, provider: "email", providerUserId: email, passwordHash: data.passwordHash }),
        ]);
      }
      await promoteIfConfiguredAdmin(c, userId, "email", email);
      return c.json({ linked: true });
    }

    if (existing) fail(409, "That email already has an account. Log in instead.");
    const userId = await db.transaction(async (tx) => {
      const [created] = await tx.insert(users).values({ displayName: data.displayName ?? "Player" }).returning({ id: users.id });
      await tx.insert(userIdentities).values({ userId: created!.id, provider: "email", providerUserId: email, passwordHash: data.passwordHash });
      return created!.id;
    });
    await promoteIfConfiguredAdmin(c, userId, "email", email);
    return c.json({ token: await createSession(db, userId) });
  })

  .post("/login", async (c) => {
    const body = await jsonBody(c);
    const email = readEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    await limitByAddress(c);
    await limit(c, `login:${email}`);

    const login = await findEmailLogin(c, email);
    if (!login?.passwordHash) {
      // Signed up but never opened the link? Say so, but only to someone who knows the password.
      // Only the newest pending signup is checked, so this stays one password check (CPU budget, see password.ts).
      const [pending] = await c.var.db
        .select({ data: authStates.data })
        .from(authStates)
        .where(and(eq(authStates.email, email), eq(authStates.kind, "signup"), gt(authStates.expiresAt, nowIso())))
        .orderBy(desc(authStates.createdAt))
        .limit(1);
      const pendingHash = pending && (JSON.parse(pending.data ?? "{}") as { passwordHash?: string }).passwordHash;
      if (!pendingHash) await fakeVerify(password);
      else if (await verifyPassword(password, pendingHash)) {
        fail(403, "Confirm your email first: open the link we sent you. (Can't find it? Sign up again for a new one.)");
      }
      fail(401, "Wrong email or password");
    }
    if (!(await verifyPassword(password, login.passwordHash))) fail(401, "Wrong email or password");

    await promoteIfConfiguredAdmin(c, login.userId, "email", email);
    return c.json({ token: await createSession(c.var.db, login.userId) });
  })

  /** Emails a reset link if the address has an account. Answers the same either way. */
  .post("/forgot", async (c) => {
    const body = await jsonBody(c);
    const origin = checkOrigin(c, c.req.header("Origin"));
    const email = readEmail(body.email);
    await limitByAddress(c);
    const login = await findEmailLogin(c, email);
    if (login && (await emailBudget(c, email)) === "ok") {
      await sendResetLink(c, origin, email, login.userId, "Someone asked to reset the password for the Kaizo64 account that uses this email.");
    }
    return c.json({ sent: true });
  })

  /** The link from a reset email: sets the new password, logs out everywhere else, and logs in here. */
  .post("/reset", async (c) => {
    const body = await jsonBody(c);
    const password = readNewPassword(body.password);
    const row = await takeToken(c, body.token, ["reset-password"]);
    const userId = row.linkUserId!;
    const db = c.var.db;
    const [login] = await db
      .select()
      .from(userIdentities)
      .where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, "email"), eq(userIdentities.providerUserId, row.email!)));
    if (!login) fail(400, "That email isn't a login for any account any more.");
    await db.batch([
      db.update(userIdentities).set({ passwordHash: await hashPassword(password) }).where(eq(userIdentities.id, login.id)),
      db.delete(sessions).where(eq(sessions.userId, userId)),
      db.delete(authStates).where(and(eq(authStates.kind, "reset-password"), eq(authStates.linkUserId, userId))),
    ]);
    return c.json({ token: await createSession(db, userId) });
  })

  /** Changes the password of the logged-in account, and logs out its other sessions. */
  .post("/password", async (c) => {
    const user = requireUser(c.var.user);
    const body = await jsonBody(c);
    const password = readNewPassword(body.password);
    await limit(c, `password:${user.id}`);
    const db = c.var.db;
    const [login] = await db
      .select()
      .from(userIdentities)
      .where(and(eq(userIdentities.userId, user.id), eq(userIdentities.provider, "email")));
    if (!login?.passwordHash) fail(400, "This account has no email login");
    if (!(await verifyPassword(typeof body.current === "string" ? body.current : "", login.passwordHash))) {
      fail(403, "Your current password is wrong");
    }
    await db.batch([
      db.update(userIdentities).set({ passwordHash: await hashPassword(password) }).where(eq(userIdentities.id, login.id)),
      db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.id, user.sessionId))),
    ]);
    return c.json({ ok: true });
  });

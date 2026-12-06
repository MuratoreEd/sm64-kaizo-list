import type { Env } from "./env";

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Is this a site origin we serve (and may redirect back to after login)? */
export function isAllowedOrigin(env: Env, origin: string): boolean {
  const allowed = (env.CORS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin) || LOCAL_ORIGIN.test(origin);
}

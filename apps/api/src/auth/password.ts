// Password hashing with PBKDF2-SHA256 from Web Crypto, which both Workers and Node have built in.
// Stored as "pbkdf2-sha256$<iterations>$<salt>$<hash>" (base64url). verifyPassword reads the
// iteration count back from the stored value, so the cost can change later without breaking old hashes.

/**
 * Sized for Cloudflare's free plan, which allows 10 ms of CPU per request: one check takes about 4 ms on a desktop CPU,
 * and no request does more than two (changing a password checks the old one and hashes the new one).
 * On Workers Paid this can go up to 100,000, the most Workers allows; older hashes keep working.
 */
const ITERATIONS = 12_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, HASH_BITS);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  return `pbkdf2-sha256$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$");
  const iterations = Number(iter);
  if (scheme !== "pbkdf2-sha256" || !Number.isInteger(iterations) || iterations < 1 || !salt || !hash) return false;
  const expected = unb64(hash);
  const actual = await derive(password, unb64(salt), iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ expected[i]!; // constant time
  return diff === 0;
}

/** Spends the same time as a real check, so a missing account can't be told apart by timing. */
export async function fakeVerify(password: string): Promise<void> {
  await derive(password, new Uint8Array(SALT_BYTES), ITERATIONS);
}

/** Problem with a new password, or null if it's fine. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters for your password`;
  if (password.length > PASSWORD_MAX) return `Keep your password under ${PASSWORD_MAX} characters`;
  return null;
}

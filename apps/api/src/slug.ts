/** Strips zero-width characters, odd whitespace and stray replacement chars. */
export function clean(s: string): string {
  return s
    .replace(/[​-‍⁠﻿�]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** URL-safe slug that keeps non-Latin letters (e.g. Japanese names). */
export function slugify(s: string): string {
  return clean(s)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/** First free slug of `text`, `text-2`, `text-3`… according to `taken`. */
export async function uniqueSlug(text: string, fallback: string, taken: (slug: string) => Promise<boolean>): Promise<string> {
  const base = slugify(text) || fallback;
  let slug = base;
  for (let n = 2; await taken(slug); n++) slug = `${base}-${n}`;
  return slug;
}

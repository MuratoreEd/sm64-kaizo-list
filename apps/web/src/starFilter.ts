import type { HackSummary, StarSummary } from "@kaizo/shared";

/** Every hack that has a star on the list, by abbreviation. */
export function allHacks(stars: StarSummary[]): HackSummary[] {
  const byId = new Map<number, HackSummary>();
  for (const s of stars) for (const h of s.hacks) byId.set(h.id, h);
  return [...byId.values()].sort((a, b) => a.abbreviation.localeCompare(b.abbreviation));
}

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A star matches when it has the hack (if one is picked) and every word of the search is in its stage or name. */
export function starMatcher(search: string, hack: string) {
  const words = fold(search).split(/\s+/).filter(Boolean);
  return (s: StarSummary) => {
    if (hack && !s.hacks.some((h) => h.abbreviation === hack)) return false;
    const text = fold(`${s.stage} ${s.name}`);
    return words.every((w) => text.includes(w));
  };
}

/** Option text for the hack filter: the abbreviation, with the full name when there is one. */
export const hackLabel = (h: HackSummary) => (h.name ? `${h.abbreviation} – ${h.name}` : h.abbreviation);

import type { HackSummary, StarSummary } from "@kaizo/shared";

/** Every hack that has a star on the list, by abbreviation, with how many stars it has. */
export function allHacks(stars: StarSummary[]): (HackSummary & { count: number })[] {
  const byId = new Map<number, HackSummary & { count: number }>();
  for (const s of stars)
    for (const h of s.hacks) {
      const e = byId.get(h.id);
      if (e) e.count++;
      else byId.set(h.id, { ...h, count: 1 });
    }
  return [...byId.values()].sort((a, b) => a.abbreviation.localeCompare(b.abbreviation));
}

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * A star matches when it has the hack (if one is picked) and every word of the search is in its
 * stage, name, or a hack's abbreviation or name: stage names repeat across hacks, so
 * "strange sands sm74" narrows it down.
 */
export function starMatcher(search: string, hack: string) {
  const words = fold(search).split(/\s+/).filter(Boolean);
  return (s: StarSummary) => {
    if (hack && !s.hacks.some((h) => h.abbreviation === hack)) return false;
    if (!words.length) return true;
    const text = fold(`${s.stage} ${s.name} ${s.hacks.map((h) => `${h.abbreviation} ${h.name ?? ""}`).join(" ")}`);
    return words.every((w) => text.includes(w));
  };
}

/** Option text for the hack filter: the abbreviation, with the full name when there is one. */
export const hackLabel = (h: HackSummary) => (h.name ? `${h.abbreviation} – ${h.name}` : h.abbreviation);

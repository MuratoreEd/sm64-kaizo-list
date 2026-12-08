import type { NamedPlayer } from "./routes/players";

/** Lowercase letters and digits only, accents dropped: "29_Hudson" → "29hudson". */
const squash = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
/** Without digits too: "29hudson" → "hudson". */
const letters = (s: string) => squash(s).replace(/[0-9]/g, "");

/** How well one of the user's names fits a player name; 0 means not at all. */
function score(mine: string, theirs: string): number {
  const a = squash(mine);
  const b = squash(theirs);
  if (a.length < 3 || b.length < 3) return 0;
  if (a === b) return 100;
  const la = letters(mine);
  const lb = letters(theirs);
  if (la.length >= 3 && la === lb) return 90; // 29hudson ~ hudson, hudson64 ~ hudson
  if (b.length >= 4 && a.includes(b)) return 70 + Math.round((20 * b.length) / a.length); // hudsonplays ~ hudson
  if (a.length >= 4 && b.includes(a)) return 50 + Math.round((20 * a.length) / b.length); // hudson ~ hudsonkaizo
  return 0;
}

/**
 * Players who might be this person, best first: compares their display name and login usernames
 * with each unclaimed player's name and old names.
 */
export function suggestPlayers(names: string[], players: NamedPlayer[], limit = 5): NamedPlayer[] {
  const mine = [...new Set(names.map((n) => n.split("@")[0]!.trim()).filter(Boolean))];
  const scored: { player: NamedPlayer; score: number }[] = [];
  for (const p of players) {
    if (p.claimed || p.banned) continue;
    let best = 0;
    for (const m of mine) for (const t of [p.displayName, ...p.aliases]) best = Math.max(best, score(m, t));
    if (best > 0) scored.push({ player: p, score: best });
  }
  return scored
    .sort((x, y) => y.score - x.score || x.player.displayName.localeCompare(y.player.displayName))
    .slice(0, limit)
    .map((s) => s.player);
}

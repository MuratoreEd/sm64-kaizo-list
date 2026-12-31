import { siteHeaderLabel, squareLabel, tierLabel, type BingoSquare, type AuditEntry } from "@kaizo/shared";

const FIELD: Record<string, string> = {
  stage: "stage",
  name: "name",
  tier: "tier",
  description: "description",
  videoUrl: "video",
  hacks: "hacks",
  achievedAt: "date",
  playerId: "player",
  displayName: "name",
  country: "country",
  abbreviation: "abbreviation",
  creators: "creators",
  url: "link",
  role: "role",
  tierLocked: "tier lock",
  isAnchor: "anchor",
  starterOrder: "place in First Steps",
  howTo: "how to get there",
  headerImageId: "header image",
  headerFocusX: "header focal point",
  headerFocusY: "header focal point",
};

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.join(" / ");
  const s = String(v);
  return s.length > 40 ? `${s.slice(0, 37)}…` : s;
}

function fieldChanges(e: AuditEntry): string {
  const after = e.after ?? {};
  const before = e.before ?? {};
  return Object.keys(after)
    .filter((k) => k in FIELD && k !== "starId")
    .map((k) =>
      k === "headerImageId"
        ? after[k] === null ? "removed the header image" : "changed the header image"
        : k === "headerFocusX" || k === "headerFocusY"
          ? "moved the header focal point"
          : k === "description" || k === "playerId"
            ? `changed ${FIELD[k]}`
            : k === "tier" && Number.isInteger(before[k] ?? 0) && Number.isInteger(after[k])
              ? `tier ${before[k] == null ? "—" : tierLabel(before[k] as number)} → ${tierLabel(after[k] as number)}`
              : `${FIELD[k]} ${show(before[k])} → ${show(after[k])}`,
    )
    .filter((s, i, all) => all.indexOf(s) === i)
    .join(", ");
}

const SIMPLE: Record<string, string> = {
  "star.create": "Added star",
  "star.archive": "Removed from the list (archived)",
  "star.restore": "Restored to the list",
  "record.create": "Added clear",
  "record.delete": "Removed clear",
  "records.reorder": "Reordered clears",
  "player.create": "Added player",
  "player.unban": "Unbanned player",
  "hack.create": "Added hack",
  "hack.delete": "Removed hack",
  "submission.create": "Submitted a clear",
  "submission.approve": "Approved a submitted clear",
  "submission.reject": "Rejected a submitted clear",
  "claim.create": "Requested player claim",
  "claim.approve": "Approved player claim",
  "claim.reject": "Rejected player claim",
  "user.link_player": "Linked account to player",
  "user.unlink_player": "Unlinked account from player",
  "image.upload": "Uploaded an image",
  "pack.dismiss": "Dismissed reports about a star pack",
  "title.remove": "Removed their title",
  "title.block": "Stopped them from setting a title",
  "title.unblock": "Let them set a title again",
  "background.create": "Added a background picture",
  "background.delete": "Removed a background picture",
};

/** One-line summary of a history entry. */
export function describe(e: AuditEntry): string {
  if (e.action in SIMPLE) return SIMPLE[e.action]!;
  switch (e.action) {
    case "star.update":
    case "record.update":
    case "player.update":
    case "hack.update":
    case "role.set":
      return `Edited: ${fieldChanges(e) || "no visible change"}`;
    case "star.move":
      return `Moved ${String(e.after?.direction ?? "")} among stars with the same tier (old manual order)`;
    case "star.consensus":
      return `Tier votes moved it from ${typeof e.before?.tier === "number" ? tierLabel(e.before.tier) : "—"} to ${typeof e.after?.tier === "number" ? tierLabel(e.after.tier) : "—"} (${show(e.after?.votes)} votes)`;
    case "vote.set":
      return `Voted tier ${show(e.after?.pickedTier)}`;
    case "event.set":
      return `Made it the ${show(e.after?.kind)} star for ${String(e.after?.startsAt ?? "").slice(0, 10)}`;
    case "guess.set":
      return `Made it a Guess the Tier clip for ${show(e.after?.day)}`;
    case "pack.update":
      return `Edited the star pack “${show(e.after?.title)}”`;
    case "pack.feature":
      return `Featured the star pack “${show(e.after?.title)}”`;
    case "pack.unfeature":
      return `Stopped featuring the star pack “${show(e.after?.title)}”`;
    case "pack.hide":
      return `Hid the star pack “${show(e.after?.title)}”`;
    case "pack.unhide":
      return `Put the star pack “${show(e.after?.title)}” back`;
    case "boss.set":
      return `Set Bowser’s health for ${show(e.after?.month)} from ${show(e.before?.hp)} to ${show(e.after?.hp)}`;
    case "bingo.swap":
      return `Swapped “${squareLabel(e.before?.square as BingoSquare)}” for “${squareLabel(e.after?.square as BingoSquare)}” on the ${show(e.after?.level)} bingo card of ${show(e.after?.month)}`;
    case "coins.adjust": {
      const coins = Number(e.after?.coins);
      return `${coins < 0 ? "Took" : "Gave"} ${Math.abs(coins)} coins: “${show(e.after?.reason)}”`;
    }
    case "vote.clear":
      return "Withdrew a tier vote";
    case "player.ban":
      return e.after?.reason ? `Banned player: “${show(e.after.reason)}”` : "Banned player";
    case "player.alias_add":
      return `Added old name “${show(e.after?.alias)}”`;
    case "player.alias_remove":
      return `Removed old name “${show(e.before?.alias)}”`;
    case "player.merge": {
      const source = (e.before?.source as { displayName?: string } | undefined)?.displayName;
      return `Merged “${source ?? "?"}” into this player`;
    }
    case "hack.merge": {
      const source = (e.before?.source as { abbreviation?: string } | undefined)?.abbreviation;
      return `Merged “${source ?? "?"}” into this hack`;
    }
    case "level_header.update":
      return e.after?.imageId === null ? "Removed the level header image" : "Changed the level header image (shared by the level's stars)";
    case "site_header.update": {
      const label = siteHeaderLabel(String(e.after?.slot ?? e.before?.slot ?? "a"));
      return e.after?.imageId === null ? `Removed the ${label} header image` : `Changed the ${label} header image`;
    }
    case "background.update":
      return "caption" in (e.after ?? {}) && Object.keys(e.after ?? {}).length === 1
        ? `Changed a background caption to “${show(e.after?.caption)}”`
        : "Changed a background picture";
    case "background.move":
      return `Moved a background picture ${String(e.after?.direction ?? "")}`;
    case "revert":
      return `Reverted an earlier change (${String(e.after?.action ?? "")})`;
    default:
      return e.action;
  }
}

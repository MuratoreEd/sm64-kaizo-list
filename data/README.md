# List data

| File | What it is |
|---|---|
| `top120.tsv` | **The list.** Order, stage, star, hack(s), tier. Tab-separated, exported from the Google Sheet. Positions come from row order. |
| `overrides.json` | **Your fixes.** Edit this, never `import.json`. |
| `import.json` | Generated. Everything that will be loaded into the database. |
| `import-report.md` | Generated. What needs your attention. |
| `cache/` | Downloaded archive pages (not committed). Delete it, or pass `--refresh`, to re-download. |

## Workflow

```powershell
npm run import:scrape
```

This reads `top120.tsv`, looks up each star on the Kaizo 64 Archive, pulls completions and descriptions, and writes
`import.json` and `import-report.md`. Read the report, fix things in `overrides.json`, and run it again until you're happy.
Archive pages are cached, so re-runs take a second or two.

Then load it. Locally:

```powershell
npm run import:load
```

Into Turso (the live site). This **replaces all list data**, so it needs `--yes`:

```powershell
npm run import:load -- --live --yes
```

> Scripts use the local file `apps/api/local.db` unless you pass `--live`, which uses the database in
> `apps/api/.env` (Turso). To use another local file, prefix it in Git Bash with `TURSO_DATABASE_URL=file:other.db`. (`npm run dev` always uses `local.db`; refresh it
> from the live site with `npm run db:pull`. `npm run dev:live` runs the local site against Turso.)

## overrides.json

```jsonc
{
  // TSV "Stage - Star" → the archive page to use. null = "the archive has no page, import with no completions".
  "starPages": {
    "Wuthering Heights - The Ruby Shards": "https://sites.google.com/view/kaizo64archive/...",
    "A New Love - Red Coins": null
  },

  // Player name as written on the archive (case-insensitive) → the name to use.
  // Use this to merge one person's different names; the old name is kept as an alias.
  "players": {
    "あやだか (ayadaka)": "Ayadaka",
    "MorningStorm64": "MorningStorm SM64"
  },

  // Hack abbreviation (as in the TSV) → full name, shown on star pages.
  "hacks": {
    "TWDE": "Treasure World Dream Edition"
  },

  // Completions for stars the archive doesn't have, in clear order. Added after any archive completions.
  "completions": {
    "A New Love - Red Coins": [
      { "player": "SomePlayer", "videoUrl": "https://youtu.be/..." }
    ]
  }
}
```

The keys under `starPages` and `completions` must match the TSV exactly: `Stage - Star`, with a spaced hyphen.

## Extending the list (adding stars to a live site)

`top 120-360.txt` holds #121 onwards (columns: stage, star, course, star number, hack, tier; no header).
`import:scrape` reads it after `top120.tsv`, so `import.json` covers both.

`import:load` **wipes** the list and won't run once accounts are linked. To add new stars to a list that's
already in use, use `import:extend`. It only adds stars that aren't in the database yet (with their clears),
matches players by name or old name, creates the rest, and never changes anything already there.

```powershell
npm run import:extend
```

That's a preview: it writes `extend-report.md` (new stars, new players) and changes nothing. Check the new
players for people already on the list under another name. Then:

```powershell
npm run import:extend -- --apply --live --yes
```

(`--live --yes` writes to Turso; without them it writes to local.db.) Re-running is harmless:
stars already there are skipped. On the site the list is split by position into Main (#1–120),
Extended (#121–240) and Ultra Extended (#241+), set in `LIST_SECTIONS` in `packages/shared`.

## Adding new stars from the Google Sheet

The sheet's monthly sorted tab ("sorted list format") is the most complete source. To add whatever it has
that the site doesn't:

```powershell
npm run import:sheet
```

This downloads the sorted tab, compares it with the database (local.db; add `-- --live` to compare with the
live site), and writes the stars the site doesn't have
yet to `sheet-new.tsv` (same columns as `top 120-360.txt`, with the sheet's rating as the tier), plus
`sheet-report.md`. Matching ignores case, punctuation and accents. A star with the same stage and name in a
different hack counts as a different star. Nothing on the site is changed, including tiers that differ
from the sheet (the report lists those). Pass `--gid=<number>` to use another tab.

Then run `import:scrape` (it reads `sheet-new.tsv` after the other two files and finds clears on the
archive), and `import:extend` as above.

## Legacy tiers (the sheet's ratings, in thirds)

```powershell
npm run import:legacy
```

Downloads the sheet's sorted tab, gives every star it rates that rating as its legacy tier, and re-bins the star
into the low, mid or high third of its whole tier (docs/TIER_SYSTEM.md, "Thirds"). A dry run writes
`legacy-report.md`, which lists the stars the sheet doesn't rate. `-- --apply` writes it to local.db; add
`--live --yes` for Turso. Re-running it resets rated stars to the sheet's tier, so mod edits to them are lost.
Stars named differently on the site and in the sheet go in `SHEET_NAMES` in `apps/api/scripts/import/common.ts`.

## Hack names and links

```sh
npm run import:hacks
```

Fills in blank hack names, creators and links from `hack-details.json`: matches with
[sm64romhacks.com](https://sm64romhacks.com/api/v1/hacks) and romhacking.com, checked by hand, each with
the reason it's believed. It never overwrites what a mod entered. That's a dry run; add `-- --apply` to
write it to local.db, or `-- --apply --live --yes` for the live database.

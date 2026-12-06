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
npm run import:load -- --yes
```

> Local commands use `apps/api/.env` if it exists, which points at Turso. To work against the local file instead,
> rename `.env` while you work, or prefix a command in Git Bash with `TURSO_DATABASE_URL=file:local.db`.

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

## Extending the list

Positions are just row numbers, so a legacy extension (121–182) is more rows in the TSV.
Nothing in the database limits the list to 120.

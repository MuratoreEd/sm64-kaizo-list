# Needs fixing

These are the findings from the logic audit of 2026-12-10 that haven't been fixed yet. Fixed in the
same change: scripts now use local.db unless you pass `--live`, approving a submission or claim twice
is now impossible, votes are recounted after claims, merges, bans and mod edits, there are tests
(`npm test`), and `import:sheet` shares its matching with `import:legacy`.

## Deploying

### Deploying the thirds scale leaves a gap

Pushing to `main` runs migration 0014 on the live database and deploys the API (`api.yml`). The site
deploys separately on GitHub Pages (`web.yml`). Until both finish, old code can read the new tiers or
new code the old ones. Final Tragedy's old 22 would show as "Low 8", for example. The sheet's ratings
only arrive when someone runs this afterwards:

```powershell
npm run import:legacy -- --apply --live --yes
```

Until then, live tiers are the converted half tiers and the Legacy column is empty. For future
scale changes, ship code that reads both scales first, or put the site into a maintenance mode
while the migration runs.

## Rating logic

### Stars moved by votes never move back

If the votes are withdrawn, a voter is banned, or a second clear raises the weight needed from 0.7
to 1.4, the star stays where the votes put it. It could fall back to its sheet tier
(`legacy_tier`). Stars the sheet doesn't rate would need a stored "base tier", which a mod's manual
edit would also set. **Needs a decision.**

### A star's move doesn't reach votes that use it as a bracket

A vote's weight depends on its bracket stars' tiers and on the voter's skill level. Mod tier edits
and archiving now recount the votes bracketed by that star (`recount` in `apps/api/src/votes.ts`).
Moves made by votes still go only one level deep, though, so weights drift until the next vote on
each affected star. A periodic or on-demand "recount everything" job would fix it.
`import:legacy` already does one.

### The next vote overwrites a mod's manual tier edit

This happens unless the star is locked. The edit form says so, but mods may expect the edit to
stick. Options: lock automatically when a mod changes the tier, or show a warning in the form.

### Re-running `import:legacy` resets every rated star to the sheet

That wipes mod edits. Stars moved by votes only stay moved if their votes still weigh enough. The
docs and the script's header now say so; a `--force` flag would be safer once the first import is done.

### A vote from a submission isn't re-checked when it's approved

Its bracket stars may have been archived or moved since the player submitted it. Minor.

### "About the same" pins the exact third

Picking "about the same" as a star puts the vote on that star's exact third. Allowing one third
either side might match how people actually judge. **Product call.**

### A "new top tier" pick can fall outside its own bracket

The vote form allows a pick one step above the current top, but the weight calculation caps the
bracket at the top. Harmless, but the mod votes page can show a pick outside the range it lists.

## Security and housekeeping

### Production accepts `localhost` as a login redirect

See `apps/api/src/origins.ts`. A crafted login link could hand a fresh session token to whatever is
listening on that port on the victim's machine. Low risk. Only allow it when `ALLOW_DEV_LOGIN` is on.

### Expired sessions and login states are never deleted

`sessions` and old `auth_states` rows pile up. Expired login states are only removed when someone
starts a login. Delete expired rows on a schedule (a Cloudflare cron trigger) or now and then on login.

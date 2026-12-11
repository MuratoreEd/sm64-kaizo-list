# Tier system redesign

> **Update 2026-12-10: tiers in thirds.** The half-tier scale below was replaced by the sheet's own whole tiers split into low, mid and high thirds. See [Thirds](#thirds-2026-12-10) at the end; where it and the sections above disagree, it wins.

Status: **built** (migration `0012_tier_votes`; see "Decisions made while building" at the end). The import of easier stars is done. Afterwards the 46 easiest stars (old tier below 0.75) were archived, so that the tier 1 floor is a full-sized group and not a thin tail. They can be restored from the mod Archived page, and each archive is in the audit log. The live list now has **1,264 active stars and 317 players with clears** (2026-12-09). Everything below was checked against that data.

## Why

Right now each star has a numeric tier (`stars.tier`, a real number, currently 0.75–11.5). Points come from list position (`pointsAtPosition` in `packages/shared/src/index.ts`). This has three problems:

1. **The numbers drift with rater skill.** "t6.0" means "takes about this long", and that keeps changing as players improve. Some players inflate ("I'm better, so it's harder than it feels"). Others deflate ("there's no way that's a t6 if I did it in 3 hours"). Neither is wrong about their own feeling, but the scale has nothing fixed to hold onto.
2. **Strict ordering is false precision.** Stars come in clumps. Nobody can honestly say whether Holy Escape – Grand Icosalemma or Strange Sands – 100 Coins is harder, but everyone can say both are easier than A New Love, which is easier than FT or TDawn.
3. **One person can't rank 1,250+ stars.** Strong players also can't tell low tiers apart. The ranking has to come from the community.

## Core model: tiers are clumps defined by stars

- **Integer tiers, starting at 1.** Tier 1 is the fixed floor. The top is open: a harder star starts a new tier and nothing below it moves. The design was planned around 25 tiers. The initial mapping below fills 1–22, which leaves room for harder stars.
- **A tier means "about as hard as the other stars in it."** It doesn't mean any number of hours. Each tier may have a few **anchor stars**: well-known, agreed placements that show new voters what the tier feels like.
- **Stars inside a tier are ties.** They have no order among themselves. Within a tier, the list shows them by clear count, most first (the best-known stars lead), then by stage and name.
- **Adjacent tiers should be noticeably different.** If two stars feel the same, they belong in the same tier.

### Initial binning (from the current tiers)

```
newTier = round(2 × oldTier) − 1
```

Each old half-step becomes one new tier. Old 1.0 → 1 (the floor covers old 0.75–1.24), old 6.0 → 11, old 11.5 → 22. This also matches the old scale's own rule in `apps/web/src/tiers.ts`, "difficulty doubles every 2 tiers": that is every 4 new tiers, and the point multiplier 1.25 compounds to 1.25⁴ ≈ 2.4 over 4 tiers.

Star counts per new tier with today's data:

| Tier | 22 | 21 | 20 | 19 | 18 | 17 | 16 | 15 | 14 | 13 | 12 | 11 | 10 | 9 | 8 | 7 | 6 | 5 | 4 | 3 | 2 | 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Stars | 1 | 1 | 0 | 2 | 4 | 9 | 9 | 12 | 14 | 20 | 34 | 48 | 37 | 50 | 60 | 72 | 91 | 89 | 154 | 174 | 165 | 218 |

The empty tier 20 is fine: tiers are defined by the stars in them, and votes will fill or close the gap. After the migration, community votes refine everything. Stars below the floor are archived, not tier 0, so the tier 1 floor stays fixed.

## Tier votes

Votes are collected in the submit form, both for clears of existing stars and for new stars.

### Brackets

A vote is a **bracket**: the voter says the star is harder than star A and easier than star B, where A and B are both **stars the voter has cleared** (approved records). Inside the bracket they also pick the tier they think fits best.

- The form does the searching, so voters don't have to. It starts from the voter's clears nearest the star's current tier and asks "harder or easier than X?" each step, a binary search over their own clears, until the bracket is as narrow as their clears allow.
- **Open brackets are allowed.** "Harder than everything I've cleared" has no upper bound, and "easier than everything I've cleared" has no lower bound. For span purposes, an open end counts as reaching the top or bottom tier.
- The vote stores the **bracket stars**, not tier numbers. The span is recomputed from those stars' current tiers every time votes are aggregated, so votes stay valid as the list moves.
- **"No opinion"** is always available, except on a new-star submission, which must be placed.
- A user has at most one vote per star. Voting again replaces the old vote.

### Weight

```
weight = (1 / √span) × distance factor
```

- **span** = number of tiers the bracket covers, counting both ends: `tier(B) − tier(A) + 1`, at least 1.
- **Skill level** = the average tier of the voter's 5 hardest clears. This uses an average because one outlier clear (a t20 plus four t10s) shouldn't define it.
- **Distance factor**, for how far the voted tier is from the voter's skill level (starting values, to be tuned):
  - Below: 8 tiers or fewer × 1, 9–12 × 0.5, more than 12 × 0.25. Strong players compress the bottom of the scale: to someone who is very good, t1 and t4 feel the same.
  - Above: 4 tiers or fewer × 1, 5–8 × 0.5, more than 8 × 0.25. Everything near a player's limit feels brutal, so stars past it get inflated. This is stricter than below because difficulty doubles every 4 tiers, but it leaves room for a breakthrough clear, which always sits a few tiers over the average of the voter's 5 hardest.

### Aggregation

- A star's **consensus tier** = the weighted median of the picked tiers, rounded to an integer.
- **Flag for mod review** when strong votes contradict each other. A strong vote is one with weight ≥ 0.5, which means a span of 4 or less. A contradiction is two strong votes whose brackets don't overlap at all.
- **Mods can lock a tier.** This is used for anchors, and for the tier 1 floor. Votes are still stored for a locked star but don't move it.
- A new star needs at least one vote (the submitter's) before it can be approved. The mod can adjust its starting tier on approval, as now.
- Recompute consensus when a vote is added or changed and when a clear is approved. A clear can widen what its player is able to bracket with.

## Points

### Per star

```
starValue(tier) = round(500 × 1.25^(tier − 1))
```

| Tier | 1 | 6 | 12 | 18 | 22 | 25 |
| ---: | --: | --: | --: | --: | --: | --: |
| Points | 500 | 1,526 | 5,821 | 22,204 | 54,210 | 105,879 |

All points are whole numbers. Decimals are no longer shown: `formatPoints` changes to no fraction digits.

### Per player (osu!-style decay)

Sort a player's clears by star value, highest first, then:

```
score = round( Σ starValue_i × 0.95^i )   for i = 0, 1, 2, …
```

The hardest clears dominate. Every extra clear still adds something, but easy clears add very little. 0.95 was chosen so that the hardest clear wins, while a large body of clears still counts. (It started at 0.92; 0.95 gives later clears more weight.)

Simulated on the live data with the initial binning (317 players):

| Multiplier | #1 | #2 | #10 | Top 10% | Median | Bottom 10% |
| --- | --: | --: | --: | --: | --: | --: |
| **1.25** (chosen) | 281,883 | 268,999 | 109,322 | 50,046 | 5,223 | 781 |
| 1.3 | 565,790 | 539,183 | 185,763 | 74,523 | 6,387 | 845 |

The import added many players whose clears are mostly low-tier, so the median is now about 5k. If the bottom of the board should read in the tens of thousands too, raise the base from 500 to 2,000 or so. That scales every number by the same factor and changes no ranking.

## List pages

The Main / Extended / Ultra Extended tabs (`LIST_SECTIONS`, cut by position 1–120 / 121–240 / 241+) are **removed**. Where the cuts fall was arbitrary, and positions don't exist in a tied-clump model.

The list is split into **pages of roughly 100 stars, cut only at tier boundaries**:

- **Grouping:** walk the tiers from the top down and keep adding whole tiers to the current page. Start a new page when adding the next tier would take the page further from 100 than stopping would.
- **Oversized tiers:** a tier that is over ~150 stars by itself becomes its own page, paginated inside (100 rows per sub-page, in the neutral order).
- **Automatic regrouping:** pages are recomputed from the current tier counts, and cached like the list, so they adjust as tiers fill up. Nobody has to set boundaries by hand.
- **Links point to tiers, not page numbers:** `/list?tier=12` opens whichever page currently holds tier 12 and scrolls to that tier's header, so links keep working when grouping shifts. Page tabs are labeled by tier range ("Tiers 13–23", "Tier 8", …).
- **Inside a page:** a header for each tier ("Tier 12 · 48 stars"), and a tier jump bar for pages that contain several tiers.

With today's data the rule gives 10 pages:

| Page | Tiers 12–22 | 10–11 | 8–9 | 7 | 6 | 5 | 4 | 3 | 2 | 1 |
|---|---|---|---|---|---|---|---|---|---|---|
| Stars | 106 | 85 | 110 | 72 | 91 | 89 | 154 | 174 | 165 | 218 |

Tiers 1–4 are single oversized tiers, so they get inner pagination.

**Section leaderboards:** with no sections, the per-section boards (`/leaderboards?section=…`, `parseSection` in `apps/api/src/points.ts`) go away, or become optional "clears in tiers X–Y" filters. The main board is the decayed score over all clears.

## Search and the hack filter at 1,250+ stars

How it works now: `ListPage.tsx` loads the whole list once (`GET /stars`, cached server-side in `computed_cache`). Search and the hack filter run in the browser through `starFilter.ts`, so typing costs no requests. That approach still holds up:

- **Payload:** the full list is about 310 KB of JSON, about 60 KB gzipped. That's fine to load once.
- **Filtering:** matching 1,264 stars per keystroke is trivial. No change is needed to `starMatcher`.

What does need attention:

- **Results ignore pages.** While a search or filter is active, show matches from every page, grouped under tier headers (today it groups by section). A broad filter can match hundreds of stars, for example hack TWDE with 80. Cap the first render at about 100 rows with a "show all N" button, or reuse the inner pagination.
- **The hack dropdown has 190 entries now,** and 79 of those hacks have only one star. A plain `<select>` is unwieldy at that size. Replace it with a type-to-filter combobox that matches abbreviation and full name, and shows the star count per hack ("TWDE – … (80)").
- **Duplicate stage names.** Stage names repeat across hacks: "Strange Sands" has 11 stars, "Spectral Shadows" 10, "Lost Shrine" 8. Show the hack next to each result, and let search match the hack abbreviation and name too, so "strange sands sm74" narrows it down.
- **Rendering:** a page or result set over about 300 rows should not render every row with its preview thumbnail at once. Lazy-load the row images (`loading="lazy"`) or window the list.
- **Server side:** `summarize` in `apps/api/src/routes/stars.ts` passes all star ids in `inArray(...)` (1,264 bound parameters). It works, but for the full list it is simpler and cheaper to read `star_hacks` and the grouped record counts without the id filter.
- **Other pickers:** any star picker, such as the submit form's star choice or mod screens, should use the same search, never one long dropdown. The bracket comparison steps in the submit form only offer the voter's own clears, so they stay short.

## Things that depend on `position` today

Position becomes derived (tier first, then the neutral order) or goes away. Places to update:

- `starPoints` / `pointsAtPosition` (points): replaced by `starValue(tier)`.
- `LeaderboardEntry.hardest`: currently the clear with the lowest position. Make it the clear with the highest tier, ties broken by fewest clears.
- `LIST_SECTIONS`, `sectionFor`, `sectionRange` and the section tabs: replaced by tier pages.
- `TieButtons` in `ListPage.tsx` and `stars.sortKey`: manual ordering inside a tier is no longer meaningful. Remove them.
- Rank numerals ("#123") on list rows, the rail preview and star pages: show the tier instead. `--d` in `tiers.ts` sizes the numeral by difficulty and can keep doing that from the tier.
- Import scripts (`apps/api/scripts/import/*`) that assign positions: assign tiers instead.

## Implementation plan

1. **Schema (new migration)**
   - `stars.tier`: change from a real to an integer, using the mapping above. Add `tier_locked` (boolean) and `is_anchor` (boolean).
   - New `tier_votes` table: `id`, `user_id`, `star_id`, `lower_star_id` (nullable, open bottom), `upper_star_id` (nullable, open top), `picked_tier`, `created_at`, `updated_at`. Unique on (`user_id`, `star_id`). No row means no opinion.
   - Drop `stars.sort_key`. Drop `stars.position`, or keep it only as a derived value.
2. **Shared (`packages/shared/src/index.ts`)**
   - Replace `POINTS`, `pointsAtPosition` and `starPoints` with `starValue(tier)` and `playerScore(values[])`.
   - Make `formatPoints` show integers.
   - Add `voteWeight(span, voterSkill, pickedTier)`, `consensusTier(votes)` and `groupPages(tierCounts, target = 100)` as pure functions so they can be unit-tested.
   - Remove `LIST_SECTIONS` and its helpers.
3. **API**
   - Rewrite `computeLeaderboard` in `apps/api/src/points.ts` to use the decayed score.
   - Add vote endpoints: get my vote, set my vote, clear my vote, and get "my bracket candidates" for a star (the voter's clears around a given tier).
   - Add a consensus recompute step, then `clearCache`.
   - Mods: a flagged-stars view, plus lock/unlock and anchor toggles in `routes/mod/stars.ts`.
   - Simplify `summarize` as described above.
4. **Web**
   - `ListPage.tsx`: tier pages, tier headers, jump bar, inner pagination, filter results grouped by tier, the hack combobox, and lazy row images.
   - `SubmitPage.tsx`: add the comparison steps, the bracket summary, the tier pick inside the bracket, and the "No opinion" button (hidden for new stars).
   - `tiers.ts`: change the meter, bands and colors from 12 tiers to the open-ended integer scale. The meter can't have a fixed maximum, so measure against the current top tier.
   - Star, player and rail views: show the tier instead of the rank number.
   - Leaderboards: show integer points, and remove the section tabs.
5. **Migration of existing data:** apply the tier mapping, mark the initial anchors, and lock the tier 1 floor.

## Decisions made while building

- **Minimum votes:** a star moves only once **3 votes count** (`VOTES.minVotes`). Below that it keeps its seeded or mod-set tier.
- **Who counts:** a vote counts only while the voter's player has an approved clear of the star and isn't banned. The submitter's vote on a new star they haven't cleared is kept but doesn't count.
- **Where votes come from:** the submit form (stored with the submission, saved as a vote when a mod approves it) **and** a "Your tier vote" panel on the page of any star you have an approved clear of.
- **Point base:** **2,000** instead of 500. Every number is ×4 (tier 1 = 2,000, tier 22 = 216,840; #1 player ≈ 1.13M, median ≈ 21k); rankings are unchanged.
- **Anchors:** none marked by the migration. Mods mark them from the star page; marking an anchor also locks its tier. Besides the lock and a badge, anchors are what the vote form compares against first, so votes are measured against the agreed reference stars.
- **Tier 1 floor:** enforced by clamping (no consensus goes below 1), not by locking all 218 tier 1 stars, so a misplaced tier 1 star can still be voted up.
- **Comparisons:** the form compares against **one star per tier** the voter has cleared, since stars in one tier are ties: an anchor if they've cleared one there, otherwise their most-cleared star in it. That takes about 4–5 questions. "About the same" ends the search with a one-tier bracket. An open top allows picking one tier above the current top.
- **Bracket candidates:** no separate endpoint; the form uses the voter's clears from `GET /players/:slug`.
- **Recounting:** on a vote set or withdrawn, and when a clear is approved, added, deleted or moved to another player (that player's voted stars are recounted). Not on a ban or unban, or when a mod edits a tier; the next vote on the star catches up.
- **Section leaderboards:** removed, not turned into tier filters.
- **List header:** the three section headers become one `list` slot, which keeps the Main list's picture.
- **Colours:** computed per tier in OKLCH (`apps/web/src/tiers.ts`), sweeping round the colour wheel as difficulty rises: muted sage and green at the bottom, teal and sky, blue and violet, magenta, crimson, red, orange, gold, and white-hot at tier 23. Chroma rises with the tier, and chips and tier numerals glow more the closer they are to the top tier (the top tiers' numerals pulse). Past 23 each tier gets a pale glowing colour 47° of hue on from the last, so a new top tier always has its own colour.
- **List page headers:** each list page can have its own picture (mod page "Header images", or "Page header" on the list). Pictures are stored per tier (`site_headers.slot = "tier-N"`), and a page shows the one on its hardest tier that has one, else the list's, so they survive pages regrouping. Mods can upload one or reuse a level's header. Tabs read `t12-22 (106)`.
- **Order inside a tier:** most clears first, then stage and name.
- **Recent activity:** tier changes from before the migration (old decimal scale) are left out; changes made by votes say so.

## Thirds (2026-12-10)

Migration `0014_thirds_legacy_tier` and `npm run import:legacy`.

- **Scale.** Tiers are the Google Sheet's whole tiers again. Whole tier N covers sheet ratings N − 0.5 to N + 0.49, cut into thirds: Low N (N−0.5 to N−0.17), Mid N (to N+0.17) and High N (to N+0.49). For example 5.5–5.83 is Low 6, 5.84–6.16 Mid 6 and 6.17–6.49 High 6. `stars.tier` stores one integer step, `3·(N − 1) + third + 1`: Low 1 = 1, Mid 1 = 2, High 1 = 3, Low 2 = 4, … Low 12 = 34. The labels are "Low 6 / Mid 6 / High 6", or "6− / 6 / 6+" where space is tight (`tierLabel`, `tierShort` in `packages/shared`).
- **Legacy tier.** `stars.legacy_tier` keeps the sheet's decimal rating. `import:legacy` downloads the sorted tab, matches stars as `import:sheet` does (including the renamed stars in `SHEET_NAMES`), sets `legacy_tier` and re-bins `tier` from it (`tierFromRating`), then re-applies votes that weigh enough. It writes `data/legacy-report.md`, which lists the stars the sheet doesn't rate (they keep their tier). The site shows the rating in an optional **Legacy** column (and on star pages), turned on under Account → Settings.
- **Migration 0014** converts everything already stored on the half-tier scale to the step holding the middle of that half tier, `floor(1.5·t) + 1`: star tiers, picked tiers of votes (stored and in submissions), per-tier header slots and tier changes in the audit log. That keeps a database consistent between deploying and running `import:legacy`.
- **Points** keep the same curve, measured from the middle of each third: `starValue = 2000 × 1.5625^(tierCenter − 1)`, so Mid 1 = 2,000 and each third is about 1.16× the one below.
- **Votes, re-scaled to steps.** Distance factor: full weight up to 12 steps (4 whole tiers) below the voter's level and 6 steps (2 whole tiers) above, half to 18 and 12. Span weight: `min(1, √(1.5 / span))`, the same weight per width of bracket as before (one third or two weigh about 1, one whole tier 0.71, two whole tiers 0.5, which is the strong-vote line).
- **Weight threshold instead of 3 votes.** 486 of the 1,264 active stars have only one or two clears, so "3 counted votes" could never move them. A star now moves once its counted votes weigh **1.4** (two decent votes; no single vote can reach it), or **0.7 per clear** when it has fewer than two clears, so the only person who has cleared a star can still move it with one decent vote (`VOTES.minWeight`, `minWeightPerClear`, `weightNeeded`).
- **Even splits.** When the weight splits exactly in half between two tiers, the consensus is their middle rounded toward the star's current tier, not the lower of the two.
- **List pages** are cut at whole tiers: each whole tier is one block, or its thirds are separate blocks once it has over 200 stars. Blocks are grouped greedily toward 100 stars, and a page under 50 joins its smaller neighbour (`groupPages`, `LIST_PAGE`). Tabs and page titles read "T7 – T12", "T5", "T3 – T3+", "T2+" (`pageLabel`); pages over 200 stars get sub-pages. With today's data: T7–T12 (89), T6 (87), T5 (89), T4 (152), T3–T3+ (113), T3− (105), T2+ (109), T2 (111), T2− (99), T1+ (125), T1−–T1 (185).
- **Settings.** Account → Settings has the theme (dark by default; the site no longer follows the OS) and the Legacy column. Both are kept in the browser (`apps/web/src/settings.ts`); `index.html` applies the theme before the first paint.

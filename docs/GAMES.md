# Games

A **Games** tab for Kaizo64: ways to play the list beyond climbing it. Planned 2026-12-27. Everything except item 14 (Discord) is built.

## How to use this document

Each item in the checklist can be built in its own session. To start one, say for example:

> Read docs/GAMES.md and build item 3, Endless Stairs. Tick it off when it's done.

Whoever builds an item should read **Ground rules**, **How it fits together** and that item's section, then tick the box and note under the item anything that turned out differently. Numbers marked *default* are starting values, meant to be tuned.

## Checklist

Suggested order. Items 1–3 need no database changes, so the tab can go live early.

| | # | Item | For | Needs | Size |
|---|---|---|---|---|---|
| [x] | 1 | Games tab + Star roulette | everyone | – | S |
| [x] | 2 | Alphabet challenge | everyone | 1 | S |
| [x] | 3 | Endless Stairs | new and mid players | 1 | S |
| [x] | 4 | Coins, season points and badges | (foundation) | 1 | L |
| [x] | 5 | Daily and weekly star | everyone | 4 | L |
| [x] | 6 | Community star packs | everyone | 4 | L |
| [x] | 7 | First Steps | new players | 4 | M |
| [x] | 8 | Guess the Tier | everyone, no emulator | 4 | M |
| [x] | 9 | Coin shop (cosmetics) | everyone | 4 | M |
| [x] | 10 | Bounty board | mid and top players | 4 | M |
| [x] | 11 | Bowser fight | everyone together | 4 | M |
| [x] | 12 | Monthly bingo | everyone | 4 | M |
| [x] | 13 | Duels | pairs of players | 4 | L |
| [ ] | 14 | Discord announcements (optional) | growth | 5 | S |

## Decisions already made

- **Coins and season points are separate.** Coins are a wallet you spend on cosmetics and bounties. Season points rank you on the season board, can't be spent, and restart each season.
- **The main leaderboard is untouched.** It stays purely about how hard your clears are.
- **Roulette is just a spinner.** No runs, tracking or coins.
- **Daily/weekly star when you've already cleared it:** beat it again and send a new video. A mod checks it in the normal queue. It doesn't add a second clear.
- **First Steps uses the archived easy stars.**
- **Player titles are free text** with a light filter for slurs and hate speech. Arthur moderates; revisit if the community grows to several hundred people.
- **Not now:** a buddy/mentor system.

## Facts the design rests on

From a copy of the live database, 2026-12-26.

- **Small active group:** 19 accounts (15 linked to a player), and 13 players had clears added since Dec 10. Games must work with few people and no live opponent.
- **1,265 listed stars, 293 players with clears.** Hardest clear is tier 1–2 for 72 players, tier 3–4 for 80, tier 5–7 for 110, tier 8+ for 31.
- **307 stars have one clear**, 226 of them in tiers 1–3. There are only 41 tier votes.
- **Most clears have no date** (238 of 9,830 do), and old clears are often submitted in bulk. See "Fresh clears".
- **Tier 1 is not a beginner tier.** Nothing on the site suits someone who can't beat one yet.
- **816 stars have a YouTube clear that starts at the beginning of the video**: 175 in tier 1, down to 37 in tiers 8 and up.

---

## Ground rules

**One clear counts everywhere.** A player submits a clear once, as today. Every game reads approved clears and works out what it's worth. No game gets its own submit form or its own mod queue.

**Fresh clears.** Only a fresh clear pays coins or season points or counts in a timed game. Fresh means approved, with a **date cleared** on or after both the games launch date and the start of the event. Undated or older clears still fill the alphabet, stairs and packs, but pay nothing. Without this rule, one bulk submission of old clears would win every event.
- The submit form keeps the date optional, but gets a "Today" button and the line "Add the date if you want it to count in games".
- Dates have no time zone, so allow one day of slack either side.

**Accounts.** Coins, points and badges belong to the account (`users`), not the player. Boards show the linked player. Merging players then needs no extra work. Banned players are left out of every board.

**Time.** Days start at 00:00 UTC and weeks on Monday 00:00 UTC. Seasons are calendar quarters (*default*), named like `2027-Q1`. Show times in the visitor's own time zone with a countdown.

**Beta first.** New features open to beta testers, mods and admins before everyone else. `FEATURES` in `packages/shared/src/index.ts` says who each one is open to. The API checks it with `requireFeature()` and `canUse()`, the site with `RequireFeature` and `useFeature()`. The whole Games tab is one feature, `games`, in beta now. Once it's public, give each new game its own entry. Accounts without access earn no coins, even for clears that would count.

**Releasing.** Set the feature to `"everyone"`. For `games`, also:
- Set `GAMES.launch` to the release day, or clears from the beta start paying everyone.
- Decide whether testers keep their beta coins, season points and badges. Nothing resets them by itself.

**Voice and look.** Follow `apps/web/DESIGN.md` and `PRODUCT.md`: plain and unofficial, no hype. Tier colours mean difficulty only, gold marks the one main thing in view, and both themes must work. No streaks that punish a missed day. The list itself gets no new elements, since returning players come first.

**Returning players and visitors.** Every page must make sense logged out and with zero clears. Judge pages as a regular player, not as a mod.

---

## How it fits together

### Pages

Add `Games` to the nav in `apps/web/src/Layout.tsx`, between Leaderboards and Resources, and routes in `main.tsx`:

`/games` (hub), `/games/roulette`, `/games/star`, `/games/alphabet`, `/games/stairs`, `/games/packs`, `/games/packs/:slug`, `/games/first-steps`, `/games/guess`, `/games/bingo`, `/games/bowser`, `/games/bounties`, `/games/duels`, `/games/duels/:id`, `/games/season`, `/games/shop`

The hub is a plain list, not a grid of cards. What's happening now comes first, then the always-open games with your own progress:

```
Games                                         240 coins · 7th this season

New to kaizo? Start with First Steps.         (only logged out or with no clears)

Today      1   Lost Bay Town – Ghosty 12 Red Coins        6h left   Submit
This week  2+  ...  easy      5 cleared it
           4   ...  medium    2 cleared it
           6−  ...  hard      nobody yet
Bowser     ███████████░░░░░░  1,240 of 2,000 left · 9 players in

Guess the Tier      today's five clips                    not played
Endless Stairs      18 of 32 steps                        next: 4+
Alphabet            21 of 26 letters                      missing Q U X Y Z
Star packs          14 packs, 3 finished
Bingo               January card, 1 line
Bounties            5 open, best pot 180
Duels               your turn against ...
Star roulette       spin a random star
```

Only show rows for games that exist. Reuse the star row look from the list (`tierStyle()` in `apps/web/src/tiers.ts`).

### Code layout

- **Rules** go in a new `packages/shared/src/games.ts`, exported from `index.ts`, as pure functions with tests in `packages/shared/test/`. All tunable numbers sit in one `GAMES` constant there.
- **API:** routes in `apps/api/src/routes/games/`, mounted at `/games` in `app.ts`; logic in `apps/api/src/games/`. Mod routes go under `routes/mod/games.ts`.
- **Web:** pages in `apps/web/src/pages/games/`, shared pieces in `apps/web/src/games/`.
- `StarChooser` has its own file now, `apps/web/src/StarChooser.tsx`.

### Reuse

| Need | Already there |
|---|---|
| The whole list in the browser | `useQuery({ queryKey: ["stars"], queryFn: api.stars })` |
| Search and hack filter | `starMatcher`, `allHacks` (`starFilter.ts`), `HackFilter.tsx` |
| Star card with picture | `StarPreview` (`rail.tsx`) |
| A player's level | `skillLevel()` in shared: average tier of the 5 hardest clears |
| A star's rating on the old scale | `tierCenter()` in shared |
| Embedded video | `VideoEmbed`, `youtubeId` (`video.tsx`) |
| Level pictures | `level_headers`, `levelKey()`, `GET /backgrounds` |
| Random picks | `randomPick()` in `hackClear.ts` (export it) |
| Atomic "take it once" updates | the approve handler in `routes/submissions.ts` |

### Limits to respect

- **50 statements per API request** on Workers. A full-hack approval can add 78 clears, so read in bulk and insert rewards in one statement.
- **Database reads are billed.** Go through `cached()` in `cache.ts`, and put the date in the key for daily things (`games:star:2027-01-05`).
- **A game write must not empty the list cache.** Rebuilding the list and leaderboard reads about 22,000 rows. Item 4 gives games their own cache counter. Until then, call `listUnchanged(c)` on game writes.
- **Migrations run on the live database** when `main` is pushed. Only add tables and columns, never change existing ones. Never pass `--live` while developing.
- **The site and API deploy separately.** New pages must cope with an API that doesn't know them yet, for example by hiding the row.

### Before ticking an item off

`npm run typecheck` and `npm test` pass; the page was checked in the browser on the local database (`api-local-db` and `web-local-db` in `.claude/launch.json`) as a logged-out visitor, a new account and a regular player, in both themes and at phone width; `prefers-reduced-motion` is respected.

---

## 1. Games tab + Star roulette

**What it is.** A button that gives you a random star from the list. Settles "what should I play tonight?"

**How it plays.** Pick a tier range (*default*: one tier either side of your level, or T1–T3 without clears), optionally a hack, then Spin. The result shows the star card with links to its page and hack download, then "Spin again" and, if you're logged in, "Submit your clear".

Options: "Only stars I haven't cleared" (on by default with a player), "Only stars with one clear".

**On screen.** One wide reel of star rows that scrolls past and slows to a stop on the pick, about 2 seconds. Clicking again during a spin skips to the result. With reduced motion, the result just appears.

**Build.** Browser only, no API. Uses the loaded star list. Keep the settings in the URL so a range can be shared (`/games/roulette?from=4&to=12`). Every star in the range is equally likely.

**Watch out.** Ranges with no matching star need a clear message, not a dead button. The hub page is part of this item, showing just roulette for now.

**Done when** the Games tab is in the nav, the hub shows, and a spin always lands inside the chosen filters.

**Built 2026-12-27.** Different from the plan:
- The hub has two lists, "On now" (daily and weekly stars) and "Any time" (roulette, season board). New always-open games go in the second.
- "Only stars I haven't cleared" is kept in the URL as `cleared=1` when it's turned off, so a shared link follows the other person's own clears.

## 2. Alphabet challenge

**What it is.** Clear a star for every letter from A to Z.

**How it plays.**
- A star fits a letter if its **star name or its level name** starts with it. Skip anything that isn't a letter and fold accents, so "15 Zesty Gyatts" is Z.
- One star can fill both of its letters (*default*).
- Clears you already have count. Your hardest star for a letter is the one shown.
- Ranked by letters filled, then by the total points of the shown stars, so there's always a harder Q to find.

**Why level names count.** No star name starts with X. Two stars fit through the level Xishuangbanna Rainforest, one of them Low 2, so X is possible but special. The other rare letters are Z (6), Y (14), Q (16) and J (21). All 26 can be filled using only tier 1 and 2 stars, so newer players can finish it too. Today one player has all 26, five have 25, and the median is 8.

**On screen.** A 26-tile board. A filled tile has the letter, the star and its tier chip. An empty tile opens a list of stars that fit, easiest first. Below it, the ranking of all players. A small version goes on player pages.

**Build.** A pure `alphabetBoard(clears)` in shared. Your own board comes from `GET /players/:slug`. The ranking is a cached `GET /games/alphabet`, built from approved clears and the star list the way `computeLeaderboard` in `points.ts` does it.

**Coins** (after item 4). A fresh clear that fills an empty letter: 5 coins. All 26: a badge.

**Done when** board and ranking agree with each other and update after a clear is approved.

**Built 2026-12-27.** Different from the plan:
- Filled tiles open their list of stars too, with the ones you've cleared marked, so you can look for a harder one.
- A star shown for two letters counts its points for both.
- The rankings of this game and the stairs are built and stored together (`apps/api/src/games/collections.ts`), since both read every clear.
- If the clear that paid for a letter or step is removed, its coins go, even when another clear still fills it. That other clear doesn't get paid instead.
- The badges here and in item 3 are worked out on the player page from their clears (`collectionBadges`).

## 3. Endless Stairs

**What it is.** A staircase with one step per tier third, from Low 1 to the top. Clear any star on a step to light it. This is the clearest answer on the site to "what should I play next?"

**How it plays.**
- Clears you already have light their steps. Steps with no star are skipped (Low and High 11 are empty now, leaving 32 steps).
- Your score is **steps lit**. Your longest run without a gap, counted from the bottom, is shown beside it as a second goal.
- The first unlit step above your longest run is your **next step**, with three suggested stars: an anchor if there is one, then the most cleared, each with its download link.

**Why not count only an unbroken climb.** 216 of 293 players have no Low 1 clear (there are only 40 such stars), so most would start at zero, veterans included.

**On screen.** A tall staircase read from the bottom up, each step in its tier colour, unlit steps dim. Open it at your next step. First Steps (item 7) later becomes the basement below step 1. Tapping a step lists its stars.

**Build.** A pure `stairs(clears, tiersInUse)` in shared. Cached `GET /games/stairs` for the ranking.

**Coins** (after item 4). A fresh clear that lights a step: 10 coins. Badges at 10, 20 and 30 steps.

**Watch out.** Tiers move with votes, so a step can go dark again. Coins already paid stay paid, and the same step never pays twice.

**Done when** a player with no clears sees a friendly first step, and a top player sees their gaps.

**Built 2026-12-27.** Different from the plan:
- The staircase scrolls inside its own box, so opening it at your next step doesn't move the page. The next step and its suggested stars come above it.
- Only the badge for the most steps shows, not all three.
- Equal steps are ranked by the unbroken run from the bottom.

## 4. Coins, season points and badges

The foundation for everything after it. Build it with no game attached except the plain reward for a clear.

### Rewards table (*defaults*)

`rating` is `tierCenter(tier)`: 1 for Mid 1, 6.33 for High 6.

| For | Coins | Season points |
|---|---|---|
| Any fresh clear | 10 (at most 50 per submission, 100 a day) | – |
| First tier vote on a star you've cleared | 2 (at most 20 a day) | – |
| Daily star | 20 | rating × 2 |
| Weekly star, each of the three | 50 | rating × 10 |
| New alphabet letter | 5 | – |
| New stair step | 10 | – |
| Finishing a featured pack | 10 per star freshly cleared for it, up to 100 | – |
| Someone finishing your pack | 10, up to 100 per pack | – |
| Guess the Tier, per day | up to 10 | up to 5 |
| First Steps | 20 per step, 100 for finishing | – |
| Bingo line: easy / medium / hard | 10 / 20 / 40 | 5 / 10 / 20 |
| Full bingo card | 100 | 50 |
| Helping beat Bowser | 50 | 10 for taking part, 10 more if he falls |
| Claiming a bounty | the pot | rating × 10 |
| Winning a duel | 30 (10 for finishing it) | 10 |

An active player should earn roughly 500–700 coins a month. Daily = a fifth of weekly comes from the old list's events, as described in the Resources page draft. The archive pages checked on 2026-12-27 don't mention those events, so confirm with someone who played them.

### Data (one migration)

**`rewards`**: one row per payment, never edited.
`id, user_id, key, kind, coins, points, season, record_id, submission_id, note (JSON), created_at, revoked_at`, unique on (`user_id`, `key`).

- The key makes each payment happen once: `clear:123`, `daily:2027-01-05`, `stairs:14`, `letter:Q`.
- Your balance is the sum of `coins` that aren't revoked. Spending is a negative row.
- Spend in a single statement that inserts only if the balance covers it, so two clicks can't overspend.

**`badges`**: `user_id, key, season, created_at`. Only for one-time events (seasons, Bowser, bingo). Badges for collections (alphabet, stairs, packs) are worked out from clears, so they need no storage and work for players without an account.

### Paying out

`apps/api/src/games/settle.ts`:
- `settleClears(tx, playerId, clears)` runs inside the same transaction that adds clears. Each game adds one rule that returns the rewards it owes. It writes them all with one insert that ignores duplicates.
- `revokeClears(tx, recordIds)` marks rewards from removed clears as revoked. A balance may go below zero; you just can't spend until it recovers.

Call them wherever clears change:
- `routes/submissions.ts`: approving a clear, a new star or a full hack
- `routes/mod/records.ts`: adding, editing (player or date) and deleting a clear
- `revert.ts`: reverting `record.create` and `record.delete`

Accounts linked to a player later aren't paid for the past.

### Cache

Give `cached()` an optional `"games"` scope with its own counter row (`__epoch:games`). `clearCache()` bumps both counters. Game writes bump only the games one. The cleanup query in `clearCache` has to keep both counter rows.

### Pages

- **Season board** at `/games/season`: rank, player, points and where they came from, with past seasons in a menu. When a season ends, the top 3 and everyone over 100 points get a badge.
- **Coin history** on the Account page: every reward in plain words ("Weekly star: 50").
- **Badges** on player pages, as a simple row with names.
- **Mods:** give or take coins with a reason, written to the audit log.

**Tests.** Paying twice does nothing; revoking works; an undated clear pays nothing; a 78-star full hack stays under 50 statements and pays 50 coins; overspending is refused.

**Done when** approving a dated clear pays exactly once and removing it takes the coins back.

**Built 2026-12-27.** Different from the plan:
- The first season is `2027-Q1`, and the launch days in December 2026 count toward it, so there's no four-day season. The launch date is `GAMES.launch`.
- Season badges are given 14 days after a season ends, so late approvals still count. The nightly job does it.
- The daily limits for clears go by the day of the submission, not the day a mod approved it.
- `rewards.record_id` has no foreign key on purpose: a removed clear can come back with the same id, and its reward comes back with it.
- A vote's coins are tied to the clear, so they are taken back and restored with it.
- `spend()` was first used by the bounty board (item 10), then the coin shop (item 9).

## 5. Daily and weekly star

**What it is.** Everyone plays the same star, at the same time. The Resources page draft says the old list ran these too.

**How it plays.**
- **Daily:** one star. Monday to Friday from tiers 1–2, weekends from tier 3.
- **Weekly:** three stars, one easy (T1–T2), one medium (T3–T4), one hard (T5–T7). Enter any or all.
- First clear: submit as usual; the site sees it's an event star and counts it.
- **Already cleared it:** the Submit page allows a new video while the event runs. A mod approves it like any clear. You get the reward, and your clear on the star page stays as it was.
- It counts if you **submitted** before the end plus 12 hours, however late a mod gets to it.

**Picking.** Random, from stars with at least 2 clears, a clear video and a hack download link, not used in the last 120 days. Mods can set or replace upcoming picks. Future picks are visible to mods only.

**On screen.** The star card, a countdown, who has cleared it so far with their videos, and past stars underneath.

**Data.**
- `star_events`: `id, kind (daily | weekly), slot (easy | medium | hard, else empty), star_id, tier, starts_at, ends_at, picked_by`, unique on (`kind`, `slot`, `starts_at`). `tier` is stored so a later vote doesn't change the payout.
- `submissions.event_id`: set by the server when the star is a live event star. Approved submissions with an `event_id` are the entries, so no separate table is needed.

**API.** `ensureEvents(db)` creates today's and this week's picks if they're missing. It's safe to run twice. Call it from `GET /games/events` and from a Cloudflare cron trigger just after midnight. The cron needs a `scheduled` handler exported beside the app in `apps/api/src/index.ts`, and can also delete expired sessions (listed in `docs/NEEDS_FIXING.md`).

**Changes to existing code.**
- `POST /submissions` refuses a clear you already have: allow it when an event is live for that star.
- `POST /submissions/:id/approve` refuses duplicates too: for an event entry, skip creating the clear and only pay the reward.
- `SubmissionsPage.tsx`: a "weekly star" chip, and the line "They've cleared this before. Approving counts for the event and adds no second clear."

**Watch out.** Mods should check that the video is new. No tier vote is asked for on a repeat.

**Done when** a first clear and a repeat both pay once, a repeat adds no clear, and a new day gets its star with nobody doing anything.

**Built 2026-12-27.** Different from the plan:
- Entries are read from the rewards that still stand, not from approved submissions, so removing a clear also takes the player off the event's list.
- Stars are picked 7 days ahead. Mods see and swap them at `/mod/games`, until someone submits a clear for that pick.
- Rewards count for the season the event started in.
- A clear with no date, or with a date outside the event, is saved as an ordinary clear. The Submit page says so.
- A repeat needs a date and a video that differs from the one on the list.
- A full hack submission that includes an event star counts for the event too.

## 6. Community star packs

**What it is.** Players make themed sets of stars. Others try to finish them. "Every Bowser red coins", "Thin wallkick school", "Five stars that made me quit".

**Making one.** Title, short description, 3 to 30 listed stars, with an optional note per star ("do this one last"). You need a linked player with at least one clear. Packs save as a draft, then publish. At most 10 per player.

**Playing one.** Clear every star in it. Clears you already have count. The pack page shows your progress and who has finished it.

**Featured packs.** Mods feature good ones. Only featured packs pay coins, and only for stars freshly cleared after it was featured, so nobody can farm a pack of stars they already have. Once featured, only a mod can change its stars.

**On screen.** Browse page: featured first, then most finished, with filters for "good for newer players" (nothing above T2) and "nearly done". Each pack shows its tier range, the number of stars and your progress, with the picture of its hardest star's level.

**Data.** `star_packs` (`id, slug, user_id, title, description, status: draft | published | hidden, featured_at, created_at, updated_at`) and `star_pack_stars` (`pack_id, star_id, position, note`).

**API.** `GET /games/packs`, `GET /games/packs/:slug`, create, edit, publish and delete for the owner; feature and hide for mods. Hiding and featuring go in the audit log.

**Watch out.** Titles, descriptions and notes are public user text, so they go through the same light word filter as player titles (item 9; build it here, since packs come first). Mods need Hide from day one, and there should be a Report link. Archived stars drop out of a pack's count. Seed 5 or so packs before launch so the page isn't empty.

**Done when** a regular player can make, publish and edit a pack, and another can finish it.

**Built 2026-12-27.** Different from the plan:
- **No starter packs yet.** Someone who knows the stars should make the first 5 or so on the site.
- "Nearly done" means at least half cleared and not finished.
- Reports are in a `pack_reports` table, one per player and pack. Mods see them on the Games page of the mod tools, with the hidden packs.
- A featured pack can't be deleted by its author. Hiding one also stops featuring it.
- Removing any clear a finished pack was paid for takes back those coins, and the author's. Making your own pack pays you for finishing it (once a mod has featured it), but not the author's part.
- The picture is of the hardest star whose level has one. A pack without any shows its top tier.
- The word filter is `apps/api/src/wordFilter.ts`: `wordsAllowed()`. Item 9 should use `publicText()` in `games/packs.ts`, which also cleans the text.
- Writing rewards moved to `games/wallet.ts` (`pay`, `spend`, `balance`).

## 7. First Steps

**What it is.** A short path for someone who has never beaten a kaizo star, ending with their first star on the list. This is the main thing aimed at growing the scene.

**The path.**
1. **Get set up.** Links to Resources → Getting set up. You tick it yourself.
2. **See what a clear looks like.** Three short videos to pick from. You tick it yourself.
3. **Your first kaizo star.** Any one starter star.
4. **Three starter stars.**
5. **Six starter stars.**
6. **On the list.** Any listed star, with the most cleared tier 1 stars suggested.
7. **Have your say.** Vote on its tier.

Steps 3–5 let you choose from about 12 stars, so nobody gets stuck on one.

**Starter stars.** These come from the 46 easy stars archived on 2026-12-09. Only some have a clear and a video. Suggested set, easiest first (old sheet rating, clears):

| Star | Hack | Rating | Clears |
|---|---|---|---|
| Dimension of Realms – Glitchy Wallkick Party | FM | 0.58 | 4 |
| Ceful Desolation – Red Coins | LLT | 0.59 | 4 |
| Dark Rainbow Hell – Lost Secret Stars | VT | 0.60 | 4 |
| Eternal Purple Void – 15 Painful Red Coins | VoI | 0.62 | 15 |
| Below Zero – Conquer the Cold | TtR | 0.64 | 17 |
| Combination Madness – Star | CM | 0.66 | 4 |
| Canyon Memories – Red Coins | TWDE | 0.66 | 28 |
| Spiritual Ascension – Red Coins | KBR2 | 0.67 | 23 |
| Crimson Hell Cliffs – Another Caged Star | LU1.5 | 0.67 | 5 |
| Rainbow of the Damned – The Little House in the Sky | SotB | 0.71 | 30 |
| Legendary Utopia – Area 1 Red Coins | SMEJ | 0.73 | 8 |
| Light – Find the 16 Red Coins | LoD | 0.73 | 8 |

A mod should check each one: does the hack have a working download link (FM had none in the copy checked), and can a newcomer reach the star? Each needs a **"How to get there"** line (which course, or a save file), or the path fails at its first real step.

The easiest of these sits just under tier 1. If newcomers bounce off, add easier stars; any star can be marked as a starter.

**Rules.** Starter clears are submitted and approved as usual, but never count on the leaderboard or the list. A newcomer's first approved clear creates their player, as now.

**Data.** `stars.starter_order` (null: not a starter) and `stars.how_to` (text). Self-ticked steps stay in the browser.

**Changes to existing code.**
- `POST /submissions` refuses archived stars: allow starters, and skip the tier vote for them.
- `StarPage.tsx`: instead of "This star has been removed from the list", say it's a First Steps star, and show the submit button.
- `PlayerPage.tsx`: show First Steps progress, since these players have no rank yet.

**On screen.** One page, one step open at a time, plain words, no jargon without an explanation. Link to it from the hub, the login page and Resources. Not from the list.

**Coins.** Per the table. Finishing gives a badge, and the activity feed says "… made it onto the list".

**Done when** a brand-new account can go from step 1 to 7 without asking anyone for help.

**Built 2026-12-31.** Different from the plan:
- **No starter stars are set yet, so the page and its links stay empty.** A mod adds them on the Games page of the mod tools, with "How to get there" for each. That page marks stars without a download link: on 2026-12-31 only 5 of the 12 suggested ones had one (Ceful Desolation, Below Zero, Canyon Memories, Crimson Hell Cliffs, Legendary Utopia).
- Steps 1 and 2 pay nothing, since they're only ticked in the browser. Steps 3 to 7 pay 20 each, and finishing pays 100.
- Progress counts every clear, but coins and the badge need fresh ones. The page and the submit form say to add the date.
- "On the list" and "Have your say" only pay players who have cleared a starter star and had nothing on the list before launch.
- The badge is the reward for finishing (`steps:finish`), not a row in `badges`. Removing a clear a step was paid for takes back that step, and the badge.
- While games are in beta, starter stars can only be submitted by those who can see the Games tab.

## 8. Guess the Tier

**What it is.** A daily puzzle. Watch five clears, guess each star's tier. Works without an emulator or an account, so it's the easiest thing to share outside the community.

**How it plays.**
- Five clips a day, the same for everyone, one from each of T1, T2–T3, T4–T5, T6–T7 and T8+, in random order.
- Guess with a slider over the tiers, then see the real tier, the star, and what everyone else guessed on average.
- 100 points for the exact third, 10 less for each third you're off. Best possible is 500.
- Share button copies a result without spoilers:

```
Kaizo64 Guess the Tier · Jan 5 · 430/500
🟩🟩🟨🟩🟥  kaizo64.org/games/guess
```

**Fair play.** YouTube shows the video's title, so anyone can look the star up. That's fine; rewards are small. The API must not send the tier or the star before the guess.

**Data.** `guess_rounds` (`day, round, star_id, tier, video_url`), `guesses` (`user_id, day, round, guess, score`, unique per round) and `guess_totals` (`day, round, guess, count`) for the averages. Logged-out scores stay in the browser.

**API.** `GET /games/guess/today` gives the clips. `POST /games/guess/:day/:round` takes a guess and returns the answer. Logged in, your first guess is final.

**Picking clips.** Use YouTube clears without a start time (816 stars have one). Check each with YouTube's oEmbed address, which fails for removed or non-embeddable videos. Don't repeat a star within 180 days; T8+ has only 37, so allow repeats there after 30. Mods can swap a clip.

**Coins.** Day's score ÷ 50 in coins and ÷ 100 in season points.

**Watch out.** This will get far more writes than anything else on the site, so it must not touch the list cache. YouTube embeds use `youtube-nocookie.com`, as `VideoEmbed` does now.

**Done when** a logged-out visitor on a phone can play and share in a few minutes.

**Built 2026-12-27.** Different from the plan:
- **Logged-out play works but is closed while games are in beta**, since the whole tab needs a tester account. It was tried by opening the gate locally. It opens by itself when `FEATURES.games` becomes "everyone".
- Videos that clears of several stars link to aren't used either, since those are long runs.
- Clips are picked two days ahead and the tier is stored with them, so a vote during the day doesn't change anyone's score. Yesterday's clips still take guesses, for people playing at midnight.
- At most 15 videos are looked up per run, because a Worker may only make 50 requests. If YouTube doesn't answer, the clip is used anyway.
- Squares: green from 90 points, yellow from 60, red below.
- Mods can swap a clip until someone has guessed it.

## 9. Coin shop (cosmetics)

**What it is.** Something to spend coins on. Looks only, never an advantage.

| Kind | What it does | Price (*default*) |
|---|---|---|
| Caps | Small icon beside your name everywhere | Wing 300, Metal 800, Vanish 1,500 |
| Title | A line you write yourself, under your name on your player page | 150 once, then change it whenever you like |
| Backdrop | Any level picture on the site behind your player page's header | 500 |

**Titles are free text**, up to 40 characters, one line, live straight away. Arthur moderates them.
- **Light word filter**, checked by the API when a title is saved. It blocks slurs and hate speech only. Ordinary swearing is fine; several star names on the list already have some.
- It should see through the usual tricks (accents, l33t spelling, spaces or dots between letters, repeated letters), but not block innocent words that happen to contain a blocked one. The `obscenity` npm package does this and takes a custom word list; use a short list of our own, not its default one, which also blocks swearing.
- Test it both ways: a set of blocked spellings, and every star, level, hack and player name in `data/import.json` and the local database. Look at anything it flags there by hand.
- A refused title gets a plain message: "That title isn't allowed. Try another."
- **Mod tools:** a list of the newest titles with who wrote them, and Remove. Removing clears the title and keeps the unlock. A repeat offender can be stopped from setting titles. All of it goes in the audit log.
- If the community grows to several hundred people and this gets to be too much, switch to mods approving titles before they show, or to a fixed list.

Some looks are earned instead of bought: a season winner's cap, a Bowser key, the First Steps shell. Show them in the shop as "Finish First Steps" and so on, so people know they exist.

**Data.** The shop's items are a constant in shared. Owning one is a `rewards` row (`shop:cap-wing`). `user_looks` (`user_id, cap, title, title_set_at, title_blocked, backdrop_image_id`) holds what you're wearing. Strip line breaks and invisible characters from titles before saving.

**Showing caps everywhere.** Don't add fields to every API response. Add a cached `GET /games/looks` that maps player ids to looks, and a `PlayerLink` component that uses it. Then replace the plain player links (about 13 places).

**Design.** Draw original icons in the site's flat low-poly style. No tier colours and no glow, since glow means a hard tier. They must be readable at 16px in both themes.

**Done when** you can buy a cap, wear it, and others see it on the leaderboard and star pages; and you can write a title, a slur is refused, and a mod can remove one.

**Built 2026-12-31.** Different from the plan:
- `GET /games/looks` is keyed by player slug instead of id, since that's what every player link has.
- Backdrops come from the same pictures as the background slideshow.
- You can buy things before your account is linked to a player; others see them once it is.
- Player names in the mod tools stay plain, without caps.

## 10. Bounty board

**What it is.** Rewards on particular stars. The site puts them on neglected stars, and players can add their own coins to any star.

**Site bounties.** Every Monday the board is topped up to five stars that have exactly one clear, spread across tiers: T1, T2, T3, T4–T5, T6+. The pot is 20 + 20 × the whole tier. A second clear also gives the star a second possible tier vote, which the list needs.

**Player bounties.** Put 10 or more coins on any listed star. Coins leave your wallet at once. Several people can add to one pot. If nobody claims it in 60 days, everyone gets their coins back.

**Claiming.** The first person to submit a fresh clear, once it's approved. You can't claim if you'd already cleared the star or put coins in the pot. If an earlier submission is still waiting for a mod, the later one waits too.

**On screen.** Stars with their pots, biggest first, each with who put it up and time left. A small "bounty" tag on the star's own page. A list of recent claims.

**Data.** `bounties` (`id, star_id, source: site | player, pot, starts_at, ends_at, claimed_by, submission_id, closed_at`), one open per star. Stakes and refunds are `rewards` rows.

**Watch out.** Using a second account to move coins gains nothing, because coins only buy looks. Refunds must run once, even if the job runs twice. An archived star closes its bounty and refunds it.

**Done when** a pot can be added to, claimed and refunded, and the coins always add up.

**Built 2026-12-27.** Different from the plan:
- `bounties` also keeps the star's tier from when it started, which decides the season points.
- The site prefers stars whose hack has a download link and that haven't been a site bounty before. The first five go up as soon as it's released, not on the next Monday.
- A bounty that's won during the week leaves its place empty until Monday. One that would run out waits if a submission for it is still with the mods.
- If a mod removes the winning clear, the bounty opens again. If the star has a newer bounty by then, the players get their coins back instead.
- A clear a mod adds by hand doesn't win a bounty: it has to be submitted.

## 11. Bowser fight

**What it is.** A boss the whole community fights together each month. The one game where a newcomer and the best player are on the same team.

**How it plays.**
- Every fresh clear during the month hits him.
- **Damage fits your level:** a star at your level does 100. Two tiers above does 200, two tiers below does 50, limited to 25–300. With no clears yet, your first one does 100. So a tier 1 clear from a newcomer hits as hard as a tier 8 from a veteran.
- Repeating the daily or weekly star does half damage.
- One player can do at most 25% of his health, and a full-hack submission counts its five best hits, so nobody can finish him alone.
- Beat him before the month ends and everyone who landed a hit gets the coins and that month's badge. Otherwise he gets away, and only the points for taking part are paid.

**Health.** First month 2,000 (*default*). After that, 1.1 × the average damage of the last three months, at least 1,000. Mods can change it mid-month if it's clearly off.

**On screen.** Bowser with a health bar in three parts, one for each throw. Under it, the latest hits: who, which star, how much. Past fights below.

**Data.** `boss_fights` (`month, name, hp, defeated_at`). Damage is worked out from clears, not stored. A pure `bossDamage(starTier, level)` in shared: `100 × 2^((starTier − level) / 6)`, with tiers as steps, six to every two tiers.

**Watch out.** Work out a player's level without the clear being scored. Bulk submissions of old clears must do nothing, which the fresh rule covers.

**Done when** a month can be started, fought, won or lost, and paid out without a mod doing anything.

**Built 2026-12-31.** Different from the plan:
- `boss_fights` has no name: it's always Bowser. January 2027 also counts the days since launch (27 December).
- The fight and bingo are worked out together (`games/monthly.ts`), when someone opens a page that shows coins, points or badges and once a night. The result is cached with the other games.
- A clear counts for the month it was made in if it's submitted by the 3rd of the next one, as for bingo.
- Hits after he falls still give the points for taking part, but not the prize.
- This and the duels run from a second nightly job at 00:12 (`LATER_CRON`), because the first is close to the 50 requests a Worker may make.

## 12. Monthly bingo

**What it is.** A 5×5 card everyone shares, new on the 1st of each month.

**How it plays.** Three cards: **easy** (T1–T2), **medium** (T2–T5) and **hard** (T5 and up). Fresh clears that month tick every square they match. Lines pay, and the full card pays extra. The centre is free. You can play all three.

**Square ideas**, each a small check the site can do by itself:
- A star with one clear · a star with 20 or more clears · an anchor star
- Red coins · 100 coins · secrets · a Bowser level
- A hack you've never cleared a star in · three stars from one hack · a hack with one listed star
- A new alphabet letter · a new stair step · a star starting with a given letter
- A star in a given tier · two stars on one day · a star harder than any you've cleared
- Something without a clear: 400 or more in Guess the Tier · vote on three stars · finish a pack · clear a daily star · hit Bowser

**Making cards.** Built at random from the pool, with checks: every clear square has at least 10 matching stars in the card's range, and each card has at least five squares that need no clear, so beginners always have something. Mods can swap squares before the month starts.

**Data.** `bingo_cards` (`month, level, squares JSON`), fixed once the month starts. Ticks are worked out, not stored. Each square type is one tested function in shared.

**On screen.** The card, with a tick and the star that earned it. Tapping an empty square shows stars that would fill it. Below it, who has lines this month.

**Watch out.** A clear counts if submitted by the 3rd of the next month, so late approvals don't cost anyone a line. Red coins and the like are found by name, so test those against the real list (about 300 names contain "red").

**Done when** a card appears each month and ticks itself.

**Built 2026-12-31.** Different from the plan:
- Every star that ticks a square has to be in the card's tiers. A square is left out when fewer than 10 stars fit, so the hard card never asks for secrets.
- "100 coins" fits any star that asks for 100 to 199 coins.
- Your own packs don't count for "finish a pack". Other squares without a clear: guess on a number of days, a perfect guess, add to a bounty, publish a pack.
- Next month's cards are made a week ahead. Mods can swap a square for another random one until the month starts, but can't choose which.

## 13. Duels

**What it is.** HORSE, but it spells **KAIZO**. You and another player set each other stars.

**How it plays.**
1. Challenge a player. Choose a tier range, a round length (3, 7 or 14 days) and a short game (3 letters) or a full one (5).
2. Each round, **both** players pick a star for the other at the same time. It must be one **you've cleared and they haven't**, inside the range, not used before in this duel.
3. Clear yours before the round ends or take a letter.
4. First to spell the word loses. If both do so in the same round, play one more.

Because the star is always new to the person playing it, every hit is a normal clear on the list. Picking at the same time halves how long a duel takes.

**Details.**
- No pick within 48 hours: the site picks a random star that fits. If none fits, the opponent gets a free pass.
- A clear counts if it was submitted before the deadline. The round waits for the mod. A rejection is a miss.
- Unanswered challenges expire after 7 days. Either player can give up. At most three active duels each.
- No betting coins. Only the first duel a month between the same two players pays.

**On screen.** The two names with their letters, this round's stars with a countdown, past rounds below. The hub and the Games tab show "your turn".

**Data.** `duels` (`id, challenger_id, opponent_id, status, tier_min, tier_max, letters, round_days, winner_id, created_at`) and `duel_picks` (`duel_id, round, for_user_id, star_id, picked_by_site, deadline, submission_id, result`).

**API.** `advanceDuels(db)` moves on anything past its deadline. Run it from the cron and when a duel is opened.

**Watch out.** The site has no notifications, so a "your turn" marker matters here more than anywhere. Someone with 471 clears can choose from far more stars than someone with 8, so suggest a range around the lower-level player.

**Done when** two test accounts can play a whole duel, including a timeout and a rejected clear.

**Built 2026-12-31.** Different from the plan:
- You can only challenge players with an account. Both need at least as many stars to pick from as the word has letters.
- The suggested range is a tier either side of the lower-level player, and wider when one of you has too little to pick from.
- If neither player has a star left to give, the duel ends there: fewer letters wins, and the same number is a draw.
- Giving up pays only the winner, and only once a round has been played.
- The clear needs its date to count, as everywhere.
- The number on the Games tab counts challenges to answer and stars to pick, not stars you still have to clear.

## 14. Discord announcements (optional)

Post the daily and weekly stars, new bounties, a beaten Bowser and season results to the community Discord. That's where people already are, so it may bring in more players than any single game.

One webhook address in a Worker secret (`DISCORD_WEBHOOK_URL`), used by the cron from item 5. Nothing is sent when it isn't set. Never ping everyone. **Needs a yes from whoever runs the Discord server.**

---

## Still open

Each has a default, so nothing is blocked. Settle them when building the item.

| Question | Default | Item |
|---|---|---|
| Can one star fill both of its letters? | Yes | 2 |
| How long is a season? | A calendar quarter | 4 |
| Did the old weekly and daily events really score rating × 10 and a fifth of that? | Assume so | 4 |
| Should voting pay coins, given the risk of careless votes? | Yes, a little, capped per day | 4 |
| Should there be a fourth weekly star for T8+? | No, only 31 players are at that level | 5 |
| Who can feature packs? | Mods | 6 |
| Which 12 starter stars, and how do you reach each one? | The table in item 7, checked by a mod | 7 |
| May the site post in the Discord? | Not until someone there agrees | 14 |

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Weighted about **85% experienced players, 15% newcomers**:

- **Experienced players** of Super Mario 64 kaizo romhacks (primary). They come back often to check where stars sit in the tiers, pick what to attempt next, submit clears with video proof, vote on tiers, and follow their rank and points on the leaderboards. Nothing unnecessary should stand between a returning player and the list.
- **Newcomers** to the scene (secondary). They browse the list to learn which hacks and stars exist, how hard they are, and where to start. Help for them should be light and out of the way, never extra elements in a returning player's path.

Secondary roles: **beta testers** try new features before everyone else; **moderators** review submissions, claims, votes, players and star data; **admins** watch usage. Most visitors are logged out; logging in (email or Discord) is needed only to submit, vote or claim a player.

## Product Purpose

Kaizo64 is the community's ranked list of the hardest SM64 kaizo romhack stars: every star's tier, who has cleared it (with videos), and a points leaderboard built from those clears. Success is that players and newcomers alike treat it as the place to look anything up, and that clears and tier opinions flow in through the site instead of side channels.

## Positioning

It is meant to become the **single home** for the scene: replacing the community Google Sheet list, and over time the Kaizo 64 Archive as the place for star details, records and videos. What a neighbouring list cannot copy: tiers come from community bracket votes between stars the voter has actually cleared, weighted by the voter's own skill, not from one curator's numbers.

## Operating Context

- Clear videos live on YouTube, Twitch and Bilibili; star pages link or embed them.
- Submitting a clear includes a tier vote ("harder than A, easier than B" among the voter's own clears).
- Mods work a queue of pending submissions, claims and vote conflicts.
- Site at `kaizo64.org` (GitHub Pages), API at `api.kaizo64.org`.

## Capabilities and Constraints

- **Scale:** 1,264 active stars and 317 players with clears (2026-12-09).
- **Tiers** are integers from 1 (a fixed floor) upward with an open top; stars within a tier are ties, shown by clear count. Mods can lock a tier. Detail in `docs/TIER_SYSTEM.md`.
- **Points** per star are `round(2000 × 1.25^(tier − 1))` (`POINTS` in `packages/shared/src/index.ts`); leaderboards rank players by them, counting a player's clears from most valuable down, each worth 0.95× the one before.
- **Identity:** one player row per real person; several logins can attach to one player; players without logins are managed by mods; old names are kept as aliases.
- **Terminology:** star, stage/level, hack, tier, clear (an approved record), anchor star, bracket vote, claim.
- **Stack** (existing): Vite + React + React Router + TanStack Query frontend; Hono on Cloudflare Workers; Turso (SQLite).

## Brand Commitments

- Name: **Kaizo64**.
- **Community-run voice:** plain, unofficial, written by players for players. No corporate, marketing or esports-hype language.
- Current visual choices (fonts, level backdrops, light and dark themes) were explicitly **not** marked as binding; they may be changed.

## Evidence on Hand

- The real list data: stars, hacks, tiers and clears in the database, imported from the Google Sheet export (`data/top120.tsv`) and the Kaizo 64 Archive.
- Clear videos (YouTube, Twitch, Bilibili links) and in-game level screenshots (`public/headers`, `public/archive`).
- No testimonials, press or usage figures beyond the counts above; don't invent any.

## Product Principles

1. **Returning players first.** Fast lookup for players who know the list, with nothing in their way; newcomer help stays light and optional.
2. **The community decides the tiers.** Show where placements come from and make voting easy; never present a tier as one person's verdict.
3. **Clears are the proof.** Records, videos and players are the core content; everything else supports them.
4. **By players, for players.** Plain, honest, unofficial tone throughout.

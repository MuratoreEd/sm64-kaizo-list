---
name: Kaizo64
description: The community-ranked list of the hardest SM64 kaizo stars, where difficulty is the colour.
colors:
  star-gold: "#ffcf33"
  star-gold-deep: "#9a5d00"
  star-gold-ledge: "#b07800"
  void-night: "#0c1020"
  void-surface: "#141a2e"
  void-row: "#182036"
  void-line: "#263049"
  moonlight: "#eef1f8"
  dusk-muted: "#a4adc4"
  link-gold: "#ffd966"
  haze: "#eef0f3"
  paper: "#ffffff"
  haze-row: "#e4e8ee"
  haze-line: "#d6dae2"
  ink-night: "#141a2a"
  slate-muted: "#586174"
  link-bronze: "#8a5200"
  hero-night: "#080b16"
  danger-crimson: "#c02040"
  approved-green: "#2e9e5b"
  pending-amber: "#c58a00"
typography:
  hero-display:
    fontFamily: "Big Shoulders Display, sans-serif"
    fontSize: "clamp(3.4rem, 10vw, 7rem)"
    fontWeight: 900
    lineHeight: 0.9
  display:
    fontFamily: "Big Shoulders Display, sans-serif"
    fontSize: "clamp(2.8rem, 7vw, 4.75rem)"
    fontWeight: 900
    lineHeight: 0.9
  brand:
    fontFamily: "Big Shoulders Display, sans-serif"
    fontSize: "1.85rem"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "0.01em"
  headline:
    fontFamily: "Big Shoulders Display, sans-serif"
    fontSize: "1.7rem"
    fontWeight: 800
  rank:
    fontFamily: "Big Shoulders Display, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 900
    lineHeight: 1
  body:
    fontFamily: "Atkinson Hyperlegible, Noto Sans JP, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Atkinson Hyperlegible, Noto Sans JP, system-ui, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
  numeric:
    fontFamily: "Atkinson Hyperlegible, Noto Sans JP, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    fontFeature: "tnum"
rounded:
  chip: "4px"
  control: "4px"
  vote: "8px"
  card: "8px"
  panel: "8px"
  hero: "8px"
  pill: "999px"
spacing:
  xs: "0.25rem"
  sm: "0.6rem"
  md: "1rem"
  lg: "1.25rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.star-gold}"
    textColor: "{colors.ink-night}"
    rounded: "{rounded.control}"
    padding: "0.45rem 0.9rem"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-night}"
    rounded: "{rounded.control}"
    padding: "0.45rem 0.9rem"
  button-danger:
    backgroundColor: "{colors.danger-crimson}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "0.45rem 0.9rem"
  tab:
    textColor: "{colors.moonlight}"
    rounded: "0"
    padding: "0.4rem 0.85rem"
  tab-active:
    backgroundColor: "{colors.star-gold}"
    textColor: "{colors.ink-night}"
    rounded: "0"
    padding: "0.4rem 0.85rem"
  nav-link:
    textColor: "{colors.dusk-muted}"
    rounded: "{rounded.control}"
    padding: "0.55rem 0.8rem"
  input:
    backgroundColor: "{colors.void-surface}"
    textColor: "{colors.moonlight}"
    rounded: "{rounded.control}"
    padding: "0.45rem 0.6rem"
  card:
    backgroundColor: "{colors.void-surface}"
    rounded: "{rounded.card}"
    padding: "0.9rem 1rem"
  tier-chip:
    rounded: "{rounded.chip}"
    padding: "0.05rem 0.4rem"
    width: "2.2em"
  badge-first-clear:
    backgroundColor: "{colors.star-gold}"
    textColor: "{colors.ink-night}"
    rounded: "{rounded.chip}"
    padding: "0 0.45rem"
---

# Design System: Kaizo64

## Overview

**Creative North Star: "The Heat Map"**

Difficulty is the hero. Every star on Kaizo64 carries its tier as colour, length and size at once: a numeral that grows and glows as tiers climb, a bar behind each row as long as the tier is high, and a chip in a colour that runs from quiet dusty sage at tier 1, through teal, sky, electric blue, violet and magenta, to crimson, orange and gold, and on to white-hot at the top. A visitor should feel how hard a star is before they read a number.

Around that heat map sits a night setting: a deep blue-black void textured with flat-shaded low-poly triangles, with in-game level screenshots drifting behind the page. Headlines are tall, condensed and set in chunky extruded gold, in the spirit of a 1996 title screen, while body text stays in a plain, highly legible sans so the long tables read easily. Both light (a pale grey-blue haze) and dark (the void) themes are first-class; dark is where the look is at its fullest.

The look rejects two things outright: the **generic SaaS template** (flat white cards, grey text and a lone blue button) and **esports neon** (gamer-RGB glow, aggressive angles, hype styling). Glow on this site is earned by difficulty, never sprinkled for excitement.

**Key Characteristics:**
- Tier colour is information: hue, chroma and glow all rise with difficulty.
- Blue-black low-poly night and level pictures behind everything; text always sits on a near-solid, flat panel (never frosted glass).
- Condensed, extruded gold display type; plain legible body type.
- Tactile controls: gold buttons with a hard ledge underneath that press down.
- Dense, table-first layouts that favour scanning over decoration.

## Colors

A cool blue-black night with one warm voice (Star Gold, which also colours links) and a full-spectrum tier ramp that carries meaning.

### Primary
- **Star Gold** (#ffcf33): primary buttons, the active tab, the top-3 leaderboard ranks, the "first clear" badge, the active-nav marker, and the focus ring. Its partners **Star Gold Deep** (#9a5d00) and **Star Gold Ledge** (#b07800) are only ever its extrusion and shadow.

### Neutral (dark theme)
- **Void Night** (#0c1020): the page background. Deliberately less violet than the Tailwind indigo family, which reads as AI-default.
- **Void Surface** (#141a2e): cards, inputs, the sidebar and rail (the sidebar and rail at 82–88% opacity over the backdrop, with no blur).
- **Void Row** (#1a1e52): hover and active fills for nav links and pickers.
- **Void Line** (#272c68): every hairline border and row divider.
- **Moonlight** (#eef1f8): body text. **Dusk Muted** (#a4adc4): secondary text, table headers, stage names. **Link Gold** (#ffd966): links.

### Neutral (light theme)
- **Haze** (#eef0f3) background, **Paper** (#ffffff) surfaces, **Haze Row** (#e4e8ee) fills, **Haze Line** (#d6dae2) borders.
- **Ink Night** (#141a2a) body text, and the text colour on anything gold in both themes. **Slate Muted** (#586174) secondary text. **Link Bronze** (#8a5200) links (gold darkened to read on the pale page).

### Hero and status
- **Hero Night** (#080b16): the fallback behind every header picture and the backdrop.
- **Danger Crimson** (#c02040): destructive buttons only. **Approved Green** (#2e9e5b) and **Pending Amber** (#c58a00): submission status pills and notices.

### The tier ramp
Tier colours are computed in OKLCH in `src/tiers.ts`, not stored as tokens: anchor points from tier 1 `oklch(0.70 0.045 150)` through tier 13 `oklch(0.63 0.26 330)` to tier 23 `oklch(0.95 0.07 100)`, interpolated the short way round the hue circle; tiers beyond the ramp are pale and jump 47° of hue each. Each star exposes `--tc` (its colour), `--tchip` and `--tink` (background and text for anything with words on the colour: the text is whichever of dark `#15112b` or white measures higher, and the chip's lightness is nudged until it reaches 4.5:1), `--tc-light` (the colour darkened to 3:1 on the light page, for tier numerals and underlines in the light theme), `--d` (difficulty, 1 at the top tier, halving every four tiers) and `--t` (bar length).

**The Readable Chip Rule.** Text on a tier colour always uses `--tchip` with `--tink`, never `--tc` with a guessed text colour.

### Named Rules
**The Heat Rule.** Tier colours mean difficulty and nothing else. Never use a tier hue for a status, a category or decoration.

**The One Gold Rule.** Star Gold marks the one thing that matters most in view: the primary action, the active tab, a top rank, focus. If two golds compete in one area, one of them is wrong.

## Typography

**Display Font:** Big Shoulders Display (800–900), a tall condensed face set tight (line-height 0.9) and painted in extruded low-poly gold on hero headings.
**Body Font:** Atkinson Hyperlegible, with Noto Sans JP for Japanese player names and system-ui as fallback. Chosen for unambiguous letterforms in long lists of names.

### Hierarchy
- **Hero Display** (900, clamp(3.4rem, 10vw, 7rem), 0.9): the page title inside a hero banner.
- **Display** (900, clamp(2.8rem, 7vw, 4.75rem), 0.9): page `h1` outside a hero.
- **Brand** (900, 1.85rem, 1, +0.01em): the Kaizo64 wordmark.
- **Headline** (800, 1.7rem): section `h2`s and rail headings.
- **Rank / Tier numeral** (900, 1.6rem; top 3 ranks 2.6rem; tier numerals `1.6rem + d × 3rem`): numbers that are meant to be seen, sized by importance.
- **Body** (400, 1rem, 1.5): everything else.
- **Label** (400, 0.85rem): table headers and captions, in sentence case with no letter-spacing.
- **Numeric** (700, tabular figures): points, counts, right-aligned in their columns.

**The Sized-by-Difficulty Rule.** A tier numeral's size and glow come from `--d`; never hard-code a size for a particular tier.

## Layout

- **Below 900px:** a single column, max 1040px wide, with the nav as a wrapping row of links at the top.
- **900px and up:** a sticky 228px sidebar (brand, vertical nav, account at the bottom, backdrop caption) beside a content column up to 1320px, padded `1.5rem clamp(1.25rem, 3vw, 2.75rem)`.
- **1500px and up:** a third sticky rail (`clamp(340px, 21vw, 460px)`) with the hovered star's preview and recent activity. Each activity item leads with its star's tier chip (the same number-on-colour chip as the list), not a colour bar.
- **Content** is table-first: `table.list` with 0.5rem × 0.6rem cells and 1px dividers, tightening to 0.35rem side padding under 600px; secondary columns hide under 700px (`.hide-narrow`).
- **Rhythm:** small gaps of 0.25–0.6rem inside groups, 1–1.25rem between blocks, 2rem before new sections. Forms sit in a 560px narrow column.
- **Breakpoints** in use: 600, 700, 760, 900 and 1500px.

## Elevation & Depth

Depth comes from layering, not from floating cards: a fixed backdrop (low-poly tile or a level screenshot, softened by only 1.5px and dimmed toward the page colour), then flat semi-opaque panels with no backdrop blur (sidebar, rail and content column at 80–88%), then content. The level stays faintly visible everywhere; frosted glass is ruled out. Shadows are few and purposeful.

**Shadow Vocabulary**
- **Ledge** (`0 3px 0 #b07800`; pressed `0 1px 0`): under gold buttons, so they look physical and press down 2px.
- **Hero drop** (`0 1px 0 rgb(255 255 255 / 0.08) inset, 0 18px 40px -18px rgb(5 6 30 / 0.7)`): hero banners.
- **Card lift** (`0 0 0 1px var(--line), 0 14px 30px -18px rgb(5 6 30 / 0.6)`): the star preview card.
- **Menu** (`0 12px 30px -10px rgb(0 0 0 / 0.35)`): dropdowns such as the hack combobox.
- **Extrusion** (stacked `drop-shadow(0 1px 0 …)` in gold-deep tones): gold lettering and top-3 ranks.
- **Difficulty glow** (`0 0 (d³ × 14px) tier colour`): only on tier chips and numerals, growing with difficulty.

**The Readable Panel Rule.** Text never sits directly on a photo. The content column, hero gradients (fading to `rgb(8 11 22 / 0.9)`) and the solid tab strip exist so every line has a solid ground.

## Shapes

Two radii only: 4px on controls, chips, nav links and tags (tier chips, anchor and first-clear badges), 8px on panels, cards, the preview card and hero banners. Hero tabs are square. Full pills are kept only for true status tags on mod and submission pages. Borders are 1px hairlines in the line colour; tier header rows get a 2px underline in their tier colour. No coloured accent stripes on card or list-item edges: tier colour appears as chips and numerals. The low-poly triangle is the recurring form, but only as texture (page tile, gold lettering fill), never as a container shape.

## Components

### Buttons
Tactile and gold. **Primary:** Star Gold fill, Ink Night bold text, 4px radius, Ledge shadow; on press it drops 2px and the ledge shrinks; hover brightens 10%; disabled is 50% opacity. **Secondary:** surface fill, line border, a 2px line-coloured ledge. **Danger:** crimson with a darker crimson ledge, white text. **Link button:** no fill or shadow, link colour.

### Tabs
Square cells on a solid Hero Night strip along the bottom of a hero, like a 64-era menu. Inactive: translucent white text, a 10% white wash on hover. Active: a full-height Star Gold block with Ink Night bold text. Counts sit inside in a smaller, dimmer weight.

### Navigation
On wide screens, a vertical list of 4px-radius links in muted text; hover and active get the flat row fill, and nothing else. A pending-submissions count appears as a small accent pill.

### Inputs
Surface fill, 1px line border, 4px radius, inherited font. Focus everywhere is a 3px Star Gold outline offset 2px.

### Cards
Surface fill, 1px line border, 8px radius, `0.9rem 1rem` padding. Used for forms, account and mod panels; the claim prompt uses an accent border.

### Star rows (signature component)
Each star row in the list carries the Heat Map: a bar behind the first cell as long as the tier is high, painted through the full tier gradient and fading out at its end (26% opacity, 42% on hover), a faint tier-colour wash on hover, and the tier chip near the end of the row. Tiers are introduced by header rows with a large tier numeral in the tier colour that smoulders (a slow glow pulse that grows with difficulty, off under reduced motion). On load, bars grow in from zero over 1.1s.

### Leaderboard rows (signature component)
Rank numerals in the display face (top 3 larger, gold and extruded), and a gold bar behind each row as long as the player's share of the leader's points. The signed-in player's row is outlined top and bottom in gold.

### Tier chip
The tier number on a chip in its tier colour with `--tink` text, a faint inner outline so pale tiers stay visible on light backgrounds, and a glow that grows with difficulty.

### Star preview
An 8px-radius card (no coloured edge stripe), a 16:10 level picture fading to night at the bottom, the tier numeral overlapping the picture, then title, facts, a four-line clamped description and bold links.

## Do's and Don'ts

### Do:
- **Do** let difficulty drive colour, size and glow through `--tc`, `--d` and `--t` from `tierStyle()`.
- **Do** use Star Gold (#ffcf33) with Ink Night (#141a2a) text for the single most important action or state in view.
- **Do** put new look rules in `theme.css` with the `:root` prefix; `styles.css` holds structure and the superseded base palette.
- **Do** set numbers in tabular figures and right-align them.
- **Do** give every animation a `prefers-reduced-motion: reduce` fallback, as the bar growth, smoulder, backdrop fade and peek bar already have.
- **Do** keep both light and dark themes working for every new component.

### Don't:
- **Don't** drift into the generic SaaS look: flat white cards, grey text and a lone blue button.
- **Don't** use esports neon: gamer-RGB glow, aggressive angles or hype styling. Glow belongs only to hard tiers.
- **Don't** use a tier colour for anything except that tier's difficulty.
- **Don't** put text straight onto a level screenshot without a gradient or panel behind it.
- **Don't** use uppercase or tracked-out labels; headers are sentence case at 0.85rem.

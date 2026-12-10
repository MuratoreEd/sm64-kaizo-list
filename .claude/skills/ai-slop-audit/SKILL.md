---
name: ai-slop-audit
description: Find the "AI slop" tells in a website or app UI (generic defaults that make a page look machine-generated, such as Inter everywhere, indigo-to-violet gradients, glow blobs, glassmorphism, three-card feature rows, side-accent cards and empty marketing copy), screenshot each one in the real running site, and produce a labelled report the user marks keep or remove; then remove the ones they pick. Use when asked to audit for AI slop, de-slop, make a site look less AI-generated or less vibe-coded, or check a page against AI design tells.
user-invocable: true
argument-hint: "[audit | apply <report choices>] [page or url]"
---

# AI slop audit

"AI slop" is the look a model produces when nothing constrains it. Models sample the most probable pattern, so an unconstrained "landing page" or "dashboard" comes out as the average of every one in the training data (Anthropic calls this *distributional convergence*). No single tell proves a page is AI-made: each is a default, and what reads as slop is **several defaults together with no decision behind them**.

The audit has two passes, and the user decides between them:

1. **Audit**: find tells, screenshot each in the running site, and give the user a report they mark keep or remove.
2. **Apply**: remove only what the user marked, keeping everything they kept.

## Ground rules

- **The brief wins.** Read the project's design docs first (`DESIGN.md`, `PRODUCT.md`, or a theme file). A pattern that the design system chose on purpose and that carries meaning is *not* slop. Still list it if it matches a tell, but label it **Intentional (per DESIGN.md)** and explain the reasoning, so the user can make the call.
- Review the site as its real audience sees it: logged out or as a regular user, not as an admin, unless asked otherwise.
- Report only what you **saw in the rendered page**, with a screenshot. Don't flag things you only read about in the CSS.
- Rate each finding: **Strong** (reads as AI on sight), **Moderate** (generic, adds to the overall effect), **Mild** (common default, only matters together with others).
- Don't fix anything during the audit pass.

## The tells

Each tell has an ID so the user and the report can refer to it.

### Typography (T)
- **T1 Inter (or a single system sans) for everything.** This is the most cited single tell. Also Geist or Poppins used by default.
- **T2 No type contrast.** One family, two or three nearby sizes, and every heading `font-weight: 600–700`.
- **T3 Gradient text** (`background-clip: text`) in headlines.
- **T4 Costume fonts:** monospace or slab serif used only to signal "tech", or a serif headline added only to look "editorial".
- **T5 Eyebrow labels on every section:** a small uppercase, letter-spaced, colored kicker above each heading.

### Color (C)
- **C1 Indigo, violet or blue-to-purple gradients** on the hero, the primary button and the icon tints at the same time (Tailwind `indigo-500` / `violet-500`).
- **C2 Cyan or neon accent on near-black,** "dark mode = hacker".
- **C3 No warm color anywhere.** Cool grey plus one blue, the "generic SaaS" palette.
- **C4 Tinted-circle icon badges** (`bg-primary/10` plus an icon in the primary color).

### Effects (E)
- **E1 Blurred gradient blob or radial glow** behind the hero.
- **E2 Glassmorphism:** frosted `backdrop-blur` cards floating over a glow.
- **E3 Soft shadow on everything,** so every surface floats and nothing is clearly layered.
- **E4 Big border radius on everything** (`rounded-2xl`/`3xl` on cards, buttons, inputs and images alike).
- **E5 Hover lift on every card** (`hover:-translate-y-1` plus a bigger shadow), even on cards that aren't clickable.
- **E6 A pulsing "Live" dot or shimmer** used for decoration rather than real status.
- **E7 Gradient borders or animated conic borders** on cards and buttons.

### Layout (L)
- **L1 Centered hero:** big headline, one-line subhead, a filled button plus an outline button, and a badge pill above it all.
- **L2 Three equal feature cards,** each an icon, a title and two lines of text.
- **L3 The template stack:** hero, logo strip, features, stats, testimonials, pricing, FAQ accordion, CTA band, each the same width and given the same weight.
- **L4 Every section looks the same:** equal padding, equal width, no rhythm and no hierarchy.
- **L5 A fake dashboard or stats widget** shown as a hero image.
- **L6 Bento grid** used as decoration rather than to show content.

### Components (K)
- **K1 Side-accent card:** a thick colored left (or top) border on a rounded card. Often called the single most recognizable AI UI signature.
- **K2 Pill badges** ("New", "Beta", "✨ AI-powered") with tinted backgrounds, especially above the hero.
- **K3 Emoji or generic line icons** (sparkles, rocket, lightning bolt, shield) standing in for real imagery.
- **K4 Default component-library look:** shadcn or Tailwind UI defaults that haven't been changed (same radii, same `muted-foreground` grey, same focus rings).
- **K5 Uniform stat tiles:** a big number with a small label, three or four in a row.

### Copy and content (W)
- **W1 Empty hero copy:** "Unlock your potential", "Supercharge your workflow", "Built for the future of…", "Seamless", "Effortless", "Elevate".
- **W2 Made-up numbers with no source:** "10x faster", "99.9% uptime", "50k+ users".
- **W3 Placeholder people:** John Doe, Sarah Johnson, "CEO at Acme", testimonials that fit any product.
- **W4 Rule of three everywhere:** three adjectives, three features, three stats.
- **W5 Em-dash and colon-heavy microcopy,** "Not just X, but Y" phrasing, and headings phrased as questions.
- **W6 Nothing specific to the product:** the page would work unchanged for a different product.

### What's missing (M)
- **M1 No real imagery:** no product screenshots or real photos, only icons and gradients.
- **M2 Built for a screenshot, not for use:** broken focus states, weak contrast, and no empty, loading or error states.
- **M3 No point of view:** you can't tell what the product cares about most from the hierarchy.

## Audit pass

1. **Read the brief:** `DESIGN.md`, `PRODUCT.md`, the theme tokens and the global CSS. Note what the design chose on purpose.
2. **Run the site** using the project's dev or preview config. Use the browser pane to look at every user-facing page at desktop (1440 wide) and mobile (390 wide).
3. **Collect findings.** For each one, record: tell ID, a short label, the page URL, a CSS selector that frames it, a severity, one or two sentences on why it reads as slop *here*, the source location (`file:line`) to change, and a one-line suggested fix. Also flag anything DESIGN.md chose on purpose.
4. **Screenshot each finding as a file.** Use Chrome or Edge headless over the DevTools protocol (Node 22+ has a built-in `WebSocket`): navigate, wait for the page to settle, scroll the element into view, then call `Page.captureScreenshot` with a `clip` set to the element's box plus padding. `scripts/shoot.mjs` in this skill does this from a JSON list of findings.
5. **Build the report page.** Show one card per finding with the screenshot, the tell ID and label, the severity, the reason, the fix, and a **Keep / Remove / Unsure** choice plus a notes field. The page needs a "Copy choices" button that outputs a compact block like `K1 remove · E2 keep (it's the brand) · …`, which the user pastes back. Group the cards by severity. Publish it as an artifact when that's available; otherwise write a local HTML file.
6. Tell the user how many findings there are, the top few, and how to send their choices back.

## Apply pass

1. Parse the user's choices. Only change what they marked **Remove**. Ask about **Unsure** items in one message, or leave them alone.
2. For each removal, fix the cause in the design tokens or the shared component, not with one-off overrides. Keep the brand's own identity: replace the default with a decision that fits the DESIGN.md world (for example, a specific typeface instead of Inter, or a flat panel with a hard edge instead of a glass card), not with a different default.
3. Re-run `scripts/shoot.mjs` on the same findings and show before and after side by side.
4. Update DESIGN.md if a token or rule changed.

## Sources
Anti-AI-slop ban list (github.com/Laith0003/ux-skill wiki); 925studios AI slop guides; Built In, "AI Makes Bad Design Look Good Enough"; Inc., "Everyone Sees the AI Slop on Your Website"; UX Collective, "How to de-slopify your designs"; UX Planet and Towards AI on spotting AI-generated design; DEV, "Blame Tailwind's indigo-500"; Kosta Canatselis, "Spot the Slop"; Noqta and BSWEN AI-UI anti-pattern lists; Impeccable anti-patterns. These are practitioner sources, not studies: treat them as community consensus.

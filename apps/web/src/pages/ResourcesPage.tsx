import { formatPoints, HACK_LINK_TIER, POINTS, starValue, TIER_STEPS, tierFromRating, VOTES } from "@kaizo/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { formatTier, tierName } from "../format";
import { FirstStepsHint } from "../games/firstSteps";
import { tierStyle } from "../tiers";

/** An outside link with a line on what it's for. */
interface Res {
  name: string;
  href: string;
  note: ReactNode;
}

function ResList({ items }: { items: Res[] }) {
  return (
    <ul className="res-links">
      {items.map((r) => (
        <li key={r.href + r.name}>
          <a href={r.href} target="_blank" rel="noreferrer">
            {r.name}
          </a>
          <span className="muted"> · {r.note}</span>
        </li>
      ))}
    </ul>
  );
}

/** A whole sheet tier as a chip, linking to that tier on the list. */
function TierChip({ whole }: { whole: number }) {
  const t = tierFromRating(whole);
  return (
    <Link to={`/list?tier=${t}`} className="tier-num" style={tierStyle(t)} title={`${tierName(t)} on the list`}>
      {formatTier(t)}
    </Link>
  );
}

const SECTIONS = [
  ["getting-started", "Getting set up"],
  ["plugins", "Plugins"],
  ["practice-tools", "Practice & streaming"],
  ["community", "Community"],
  ["making-hacks", "Making hacks"],
  ["rules", "Completion rules"],
  ["tier-guide", "Tier guide"],
  ["how-tiers-work", "How the site works"],
  ["history", "History"],
] as const;

const EMULATORS: Res[] = [
  {
    name: "Luna's Project64",
    href: "https://github.com/Luna-Project64/Luna-Project64/releases",
    note: "the usual emulator for kaizo. A Project64 3.0 fork with the right plugins bundled, 100 savestate slots, faster loads, no nag screen and a built-in updater. Windows and Linux.",
  },
  {
    name: "Luna's Project64 for Linux",
    href: "https://github.com/Luna-Project64/Luna-Project64_Linux",
    note: "the Linux bundle.",
  },
  {
    name: "Parallel Launcher",
    href: "https://parallel-launcher.ca/",
    note: "cross-platform launcher for ParallelN64 / Mupen64Plus-Next. RHDC's recommended emulator, and its Play Now button downloads, patches and launches a hack in one click.",
  },
];

const PATCHING: Res[] = [
  { name: "Romhacking.com (RHDC)", href: "https://romhacking.com/hacks", note: "the big hack database: versions, star counts, player-rated difficulty and quality, comments, console compatibility." },
  { name: "RHDC: Getting Started", href: "https://romhacking.com/gettingstarted", note: "setting up Parallel Launcher with your RHDC account." },
  { name: "SM64Romhacks.com", href: "https://sm64romhacks.com", note: "a simpler list of hacks with downloads." },
  { name: "Floating IPS (Flips)", href: "https://dl.smwcentral.net/11474/floating.zip", note: "patches a .bps onto your own vanilla SM64 ROM (Apply Patch)." },
  { name: "SM64Romhacks online patcher", href: "https://sm64romhacks.com/patcher/", note: "the same, in the browser, nothing to install." },
  { name: "Quick Patch", href: "https://github.com/jesusyoshi54/quick-patch/releases", note: "finds a hack on sm64romhacks.com, patches it and launches your emulator." },
];

const PLUGINS: Res[] = [
  { name: "GLideN64 (Luna's fork)", href: "https://github.com/Luna-Project64/GLideN64", note: "the default graphics plugin (ANGLE GLideN64). Try its three renderers if the game lags." },
  { name: "ParaLLEl RDP", href: "https://github.com/Luna-Project64/pj64-parallelrdp", note: "accurate Vulkan graphics for newer hacks that ask for it. Use it with ParaLLEl RSP; heavy on hardware." },
  { name: "ParaLLEl RSP", href: "https://github.com/Luna-Project64/parallel-rsp", note: "the RSP plugin that goes with ParaLLEl RDP." },
  { name: "Luna's DirectInput8", href: "https://github.com/Luna-Project64/Luna-DirectInput8", note: "for keyboard. Fixes LINK's DirectInput bugs and adds modifier keys with separate X/Y multipliers." },
  { name: "NRage Input", href: "https://github.com/Luna-Project64/nrage-input", note: "most controllers, and an N64 pad on a raphnet adapter if you want to remap it. Turn off “Real N64 Range” or diagonals won't run at full speed." },
  { name: "Octomino's SDL Input", href: "https://github.com/Luna-Project64/octomino-sdl-input", note: "Switch Pro and DualShock pads, or any pad NRage won't pick up." },
  { name: "LINK's Mapper", href: "https://github.com/Luna-Project64/LMapper", note: "a fallback if the others give you trouble." },
  { name: "AziAudio", href: "https://github.com/Luna-Project64/AziAudio", note: "the audio plugin." },
  { name: "Every Luna Project64 repo", href: "https://github.com/Luna-Project64", note: "emulator, plugins and updater, all on GitHub and still updated." },
];

const PRACTICE: Res[] = [
  { name: "StarDisplay", href: "https://github.com/aglab2/SM64StarDisplay/releases", note: "shows your stars for the hack you're playing, edits your save and warps to any level. Windows." },
  { name: "Hacktice", href: "https://github.com/aglab2/hacktice/releases", note: "a Usamune-style practice ROM patch: timers, level resets, in-game savestates, music picker. Drag a ROM onto the .exe." },
  { name: "SM64 practice codes", href: "https://sites.google.com/site/sm64gameshark/codes", note: "a big list of GameShark codes." },
  { name: "LiveSplit", href: "https://livesplit.org/downloads/", note: "speedrun timer." },
  { name: "aglab2's autosplitters", href: "https://github.com/aglab2/LiveSplitAutoSplitters", note: "autosplitters for SM64 hacks." },
  { name: "OBS Studio", href: "https://obsproject.com/", note: "recording and streaming your clears." },
  { name: "NohBoard", href: "https://github.com/ThoNohT/NohBoard/releases", note: "keyboard input display." },
  { name: "KBDisplay", href: "https://github.com/yoshiyoshyosh/kbdisplay/tree/extended", note: "another keyboard input display." },
  { name: "Open Joystick Display", href: "https://archive.org/details/open-joystick-display-2.8.0-x64-windows", note: "controller input display." },
];

const COMMUNITY: Res[] = [
  { name: "Romhacking.com (RHDC)", href: "https://romhacking.com/", note: "hacks, star leaderboards, competitions and the yearly SM64 Romhack Speedrunning League." },
  { name: "Kaizo 64 Archive", href: "https://sites.google.com/view/kaizo64archive/", note: "the old home of the Hardest Kaizo Stars list, with its rules, star pages and the sheets below. No longer kept up to date." },
  { name: "Hardest Kaizo Stars Discord", href: "https://discord.gg/Zna6d3z", note: "the list's server: suggestions, ratings, completions." },
  { name: "Hardest Kaizo Stars rating sheet", href: "https://docs.google.com/spreadsheets/d/10EB3izhiRCllYq-unhXnWqM0o70NZXyuFtZvuyGHoSQ/edit", note: "every player's rating of every star, where this list's tiers started. Also has keys and endings, and a random-star roller." },
  { name: "Community Kaizo Progress", href: "https://docs.google.com/spreadsheets/d/1eJRg_cu1W7drwKZ62Omd4FJQADSuquSBOrtdNXbYv2c/edit", note: "star counts in the big kaizo hacks (50+ stars, Lug's Tiny Torture and up). Green is 100%." },
  { name: "Community Kaizo Progress Discord", href: "https://discord.gg/E3JDPB5xY5", note: "suggest changes to the progress sheet." },
  { name: "All Kaizo-Style Hacks", href: "https://docs.google.com/spreadsheets/d/1qeimG2h3WlXI02ujblMYQVQJGC358_LoSuxlpZ7Ttu0/edit", note: "every kaizo hack sorted by its hardest savestateless task, with players' star counts. Separate sections for unbeaten, demo, single-skill and meta-kaizo hacks." },
  { name: "Shuri's Library", href: "https://sites.google.com/view/shurislibrary/shuris-library", note: "ShiN3's guides: gameplay tools, a plugin guide, Luna's Project64 FAQ, hacking tips. Not updated since early 2025, so get downloads from GitHub." },
];

const MAKING: Res[] = [
  { name: "RHDC tools", href: "https://romhacking.com/tools", note: "small utilities for hack makers (float/hex converter, cutout alpha fixer…)." },
  { name: "Playtesters", href: "https://sites.google.com/view/shurislibrary/playtesters", note: "people who volunteered to playtest hacks, and what difficulty each takes." },
  { name: "Warps in ROM Manager", href: "https://sites.google.com/view/shurislibrary/hacking-tips/warps", note: "making success, failure and regular warps." },
  { name: "Music resources", href: "https://sites.google.com/view/shurislibrary/hacking-tips/music-resources", note: "porting .m64 music, instrument sets, and Luna's Extended Soundbank." },
  { name: "Console compatibility in ROM Manager", href: "https://sites.google.com/view/shurislibrary/hacking-tips/rm-console", note: "the Magic Console Patch and what to fix so a hack runs on real hardware." },
];

/**
 * What each whole tier feels like, after the rating sheet's Tiers tab (written as the sheet's tiers
 * were set, around 2021–22, so the top end has moved on since).
 */
const TIER_GUIDE: { tier: number; text: ReactNode }[] = [
  { tier: 1, text: <>The first stars that take real effort even for experienced players, though none is a long grind for them. From Red Rose Ramble (Treasure World) up to Teamwork with the Enemy (King Boo's Revenge X).</> },
  { tier: 2, text: <>Stars that stand out. Thin Wallkicks (TsucnenT's Dream) and Morbid Deadly Puzzle (Crudelo Sphere) live here: milestones for newer players, decent challenges for everyone else.</> },
  { tier: 3, text: <>A wide mix: tricky stars from regular kaizo hacks and the easier stars of super kaizos (TWDE 2nd Run, Lost Universe 2, Integration of Fragments). From Treasure World's Bowser 3 reds to TAIC's Koopa's Desert reds.</> },
  { tier: 4, text: <>Where it gets serious, and the peak of what was doable in kaizo's early years. Crudelo reds; Joy or Sorrow 120 coins up to IoF's Frigid Fragile Fate reds.</> },
  { tier: 5, text: <>Major grinds for nearly everyone, often a player's goal for a long time. Refined Glimpse Paradox reds, Slippery Toxic Castle reds; Super Mario Can't Stop up to TWDE Course 9 reds.</> },
  { tier: 6, text: <>The ceiling until late 2019. TsucnenT's Dream reds, Sudden Death Cave reds and 100 coins; Insane Inferno reds up to Wall Wall Melancholy 120 coins.</> },
  { tier: 7, text: <>Legendary-player territory. Trials of Faith coins, Hibanya's Final Memory reds, Joy or Sorrow reds, Bonds Toward the Future 120 coins, Wallkick Exhibition.</> },
  { tier: 8, text: <>Thinly explored, with big gaps. Wall Wall Melancholy reds and the hardest star in Integration of Fragments.</> },
  { tier: 9, text: <>The peak of 2021, mostly TWDE: Mario of Heaven reds and Night of Doom: The Perfect Run up to Bonds Toward the Future reds.</> },
  { tier: 10, text: <>Weeks of preparation even for the best. Everlasting Encore reds was the first star here.</> },
  { tier: 11, text: <>TsucnenT's Dawn reds, a precision stage once thought impossible.</> },
  { tier: 12, text: <>Uncharted when the guide was written. The sheet's hardest star today, Final Tragedy's Climax of the Crappy Dream (11.5), sits on its bottom edge.</> },
];

export function ResourcesPage() {
  // Clears past this count for less than half of their star's value.
  const halfAt = Math.ceil(Math.log(0.5) / Math.log(POINTS.decay)) + 1;
  const tenthAt = Math.ceil(Math.log(0.1) / Math.log(POINTS.decay)) + 1;
  const cap = Math.round(1 / (1 - POINTS.decay));
  const thirdStep = POINTS.perTier ** (1 / TIER_STEPS);
  const spanWeight = (steps: number) => Math.min(1, Math.sqrt(VOTES.fullSpan / steps)).toFixed(2);

  return (
    <>
      <h1>Resources</h1>
      <nav className="res-toc" aria-label="On this page">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`}>
            {label}
          </a>
        ))}
      </nav>

      <section className="resources-section" aria-labelledby="getting-started">
        <h2 id="getting-started">Getting set up</h2>
        <p>You need an emulator, a vanilla SM64 ROM of your own, a hack's patch file and something to apply it with.</p>
        <FirstStepsHint />
        <h3>Emulators</h3>
        <ResList items={EMULATORS} />
        <p className="res-warning">
          Don't play on Project64 1.6 or any Project64 before 3.0: a malicious ROM can run code on your computer through them. RHDC warns about the same
          problem in BizHawk before 2.10 and in current official Mupen64Plus builds.
        </p>
        <h3>Hacks and patching</h3>
        <ResList items={PATCHING} />
        <h3>Common fixes in Luna's Project64</h3>
        <ul>
          <li>
            <strong>Hack runs too fast:</strong> Options → Configuration → Config: <em>game</em> → VI Refresh Rate 1500.
          </li>
          <li>
            <strong>Graphics glitches in a newer hack, or it asks for ParaLLEl:</strong> turn on Frame buffer emulation under Graphics Settings → Frame
            buffer (and off again afterwards). If that's not enough, set that game's plugins to ParaLLEl RDP + ParaLLEl RSP with Graphics HLE off.
          </li>
          <li>
            <strong>Lag on an old PC:</strong> try the three ANGLE renderers in Graphics Settings first; Jabo's Direct3D8 is a last resort and breaks
            graphics in many hacks.
          </li>
        </ul>
      </section>

      <section className="resources-section" aria-labelledby="plugins">
        <h2 id="plugins">Plugins</h2>
        <p>Luna's Project64 ships with these; the links are for updates and source. For input, pick by what you play on:</p>
        <table className="list compact">
          <tbody>
            <tr><td>Keyboard</td><td>Luna's DirectInput8</td></tr>
            <tr><td>GameCube pad on a Wii U / Switch adapter</td><td>pj64-wiiu-gcn</td></tr>
            <tr><td>N64 pad on a raphnet adapter</td><td>raphnetraw, or NRage to remap</td></tr>
            <tr><td>Switch Pro, DualShock</td><td>Octomino's SDL Input</td></tr>
            <tr><td>Anything else</td><td>NRage Input, then SDL Input, then LINK's Mapper</td></tr>
          </tbody>
        </table>
        <ResList items={PLUGINS} />
      </section>

      <section className="resources-section" aria-labelledby="practice-tools">
        <h2 id="practice-tools">Practice and streaming</h2>
        <ResList items={PRACTICE} />
      </section>

      <section className="resources-section" aria-labelledby="community">
        <h2 id="community">Community</h2>
        <ResList items={COMMUNITY} />
      </section>

      <section className="resources-section" aria-labelledby="making-hacks">
        <h2 id="making-hacks">Making hacks</h2>
        <ResList items={MAKING} />
      </section>

      <section className="resources-section" aria-labelledby="rules">
        <h2 id="rules">Completion rules</h2>
        <p>
          The scene's standard is <strong>savestateless</strong>: one unbroken run from a fair starting point to the frame the star is collected. In
          short, from the{" "}
          <a href="https://sites.google.com/view/kaizo64archive/hardest-kaizo-stars/list/rules" target="_blank" rel="noreferrer">
            Hardest Kaizo Stars rules
          </a>
          :
        </p>
        <ul>
          <li>No loading savestates (emulator or in-game) during the run. Making them, or starting the run from one, is fine.</li>
          <li>No cheat codes that change gameplay, no edits to the hack, no macros, TAS playback, slowdown or frame advance.</li>
          <li>
            Fine: resolution, widescreen, hotkeys, changing music, fast-forward, pausing where the game lets you pause, and texture or fog changes that
            don't make anything easier to see.
          </li>
          <li>
            Start by entering the level from another level, from a spot next to where you'd respawn on death. Only use acts, cannons, cap switches and
            warps that are open before you get the star.
          </li>
          <li>Keep a permanent video of the whole run. In-game sound, the full emulator window and an input display all help if anyone has doubts.</li>
        </ul>
      </section>

      <section className="resources-section" aria-labelledby="tier-guide">
        <h2 id="tier-guide">Tier guide</h2>
        <p>
          What each tier feels like, after the rating sheet's own descriptions. They were written around 2021–22, so the hardest tiers have filled in
          since. Each tier links to its place on the list.
        </p>
        <dl className="tier-guide">
          {TIER_GUIDE.map(({ tier, text }) => (
            <div key={tier}>
              <dt>
                <TierChip whole={tier} />
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="resources-section" aria-labelledby="how-tiers-work">
        <h2 id="how-tiers-work">How the site works</h2>
        <h3>Tiers</h3>
        <p>
          Tiers are the community sheet's tiers: 1 is the easiest, difficulty roughly doubles every two tiers, and the top is open, so a star harder than
          everything on the list starts a new tier. Each tier is split into thirds, low, mid and high, written 6−, 6 and 6+ in tight spots. On the
          sheet's decimal scale, tier 6 runs from 5.5 to 6.49: Low 6 is 5.5–5.83, Mid 6 5.84–6.16 and High 6 6.17–6.49. Stars in the same third are ties,
          so the list shows them most-cleared first. You can show each star's old sheet rating as a Legacy column under Account → Settings.
        </p>

        <h3 id="votes">Votes</h3>
        <p>
          Tiers come from votes. When you submit a clear, or on the page of a star you've cleared, you place it between two stars you've cleared, harder
          than one and easier than the other, and pick the tier you think fits. The form asks about one star per tier you've cleared, anchors first, so it
          takes four or five questions. Votes remember the two stars, not their tiers, so a vote stays meaningful as the list moves.
        </p>
        <p>Each vote has a weight:</p>
        <pre className="formula">weight = min(1, √({VOTES.fullSpan} ÷ bracket width in thirds)) × distance factor</pre>
        <ul>
          <li>
            <strong>Bracket width:</strong> a tight bracket says more. One third wide weighs {spanWeight(1)}, a whole tier {spanWeight(3)}, two tiers{" "}
            {spanWeight(6)}, four tiers {spanWeight(12)}.
          </li>
          <li>
            <strong>Your level</strong> is the average tier of your {VOTES.skillClears} hardest clears. A pick up to 4 tiers below it, or 2 above, counts
            fully; further out it counts half, then a quarter. Strong players can't tell easy tiers apart, and everything past your limit feels brutal.
            The band above is narrower but still leaves room for a breakthrough clear.
          </li>
        </ul>
        <p>
          A star's tier is the weighted middle (median) of its votes, once they weigh {VOTES.minWeight} in total: about two decent votes, and more than
          any one vote can weigh, so nobody moves a star alone. A star with only one clear needs just {VOTES.minWeightPerClear}, so the only person who has
          cleared it can place it. If the weight splits exactly between two tiers, the star moves to the middle, rounded towards where it already is.
          Only votes from players with an approved clear of the star count. Two strong votes (weight {VOTES.strongWeight} or more) whose brackets don't
          overlap flag the star for the mods.
        </p>

        <h3 id="anchors">Anchors</h3>
        <p>
          Anchors are well-known stars whose tier is agreed: they show what a tier feels like. Mods mark them and lock their tier, so votes don't move
          them, and the vote form compares against them first.
        </p>

        <h3 id="points">Points</h3>
        <pre className="formula">
          star value = {formatPoints(POINTS.base)} × {POINTS.perTier}^(tier − 1){"\n"}score = Σ clear value × {POINTS.decay}^i   (your clears most valuable first, i = 0, 1, 2…)
        </pre>
        <p>
          Here “tier” is the middle of the star's third on the sheet's scale: 6 for Mid 6, 5.67 for Low 6, 6.33 for High 6. Mid 1 is worth {formatPoints(POINTS.base)}; each whole tier up is worth {POINTS.perTier}× more (×2.4 every two tiers, in step with difficulty),
          and each third about {thirdStep.toFixed(2)}× the one below. Your clears count from the most valuable down, each {POINTS.decay}× the one before,
          the way osu! adds up plays. So:
        </p>
        <ul>
          <li>Your hardest clears decide most of your score.</li>
          <li>
            Your {halfAt}th clear counts for less than half its value, your {tenthAt}th for less than a tenth.
          </li>
          <li>
            Endless clears of one tier can never add up to more than {cap}× one of them, so a new tier beats a pile of easy stars.
          </li>
          <li>Points follow the tiers: when votes move a star, everyone who cleared it gains or loses with it.</li>
          <li>Equal points share a rank. Your “hardest clear” is your highest-tier star, the one fewest people have cleared if there's a tie.</li>
        </ul>
        <table className="list compact">
          <thead>
            <tr>
              <th className="num">Tier</th>
              <th className="num">Points</th>
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((w) => tierFromRating(w)).map((t) => (
              <tr key={t} style={tierStyle(t)}>
                <td className="num">
                  <span className="tier-num" title={tierName(t)}>
                    {formatTier(t)}
                  </span>
                </td>
                <td className="num">{formatPoints(starValue(t))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <Link to="/leaderboards">See the leaderboard.</Link>
        </p>

        <h3 id="full-hack">Full-hack clears</h3>
        <p>
          You can submit every listed star of a hack from one run at once, in up to 20 video parts. Every star from {tierName(HACK_LINK_TIER)} up needs its own timed
          link. So do a few easier ones the site picks at random as spot checks: up to three, half the stars you're submitting rounded down, at least
          one. They're re-rolled every time the form loads.
        </p>

        <h3 id="list-pages">List pages and colours</h3>
        <p>
          The list is cut into pages of about 100 stars, only at whole tiers. A tier with over 200 stars is cut into its thirds; a page under 50 joins its
          smaller neighbour. Links point at tiers, not page numbers (<code>/list?tier=…</code>), so they keep working as the pages shift.
        </p>
        <p>
          Tier colours sweep the whole colour wheel as tiers rise: muted sage and green at the bottom, through teal, blue, violet, magenta, crimson, red,
          orange and gold, to white-hot at tier 12. Chroma rises with the tier and the hardest tiers glow. Any tier past that gets a pale glowing colour
          47° of hue further on, so a new top tier always has a colour of its own. The bars next to each star are its difficulty against the top tier,
          halving every two tiers down.
        </p>
      </section>

      <section className="resources-section" aria-labelledby="history">
        <h2 id="history">History</h2>
        <p>
          The list started as the{" "}
          <a href="https://top120stars.weebly.com/" target="_blank" rel="noreferrer">
            Top 120 Stars list
          </a>{" "}
          on Weebly, run by ShiN3 and inspired by the Geometry Dash Demonlist. Placements came from the ratings of players who'd cleared each star.
          It moved to the{" "}
          <a href="https://sites.google.com/view/kaizo64archive/hardest-kaizo-stars" target="_blank" rel="noreferrer">
            Kaizo 64 Archive
          </a>{" "}
          as the Hardest Kaizo Stars list, then lived on in the rating sheet, which this site imported its tiers, stars and clears from.
        </p>
        <p>
          The old list ran events too: a weekly star worth its rating × 10 points and a daily star worth a fifth of that, with seasonal event
          leaderboards. Its{" "}
          <a href="https://sites.google.com/view/kaizo64archive/hardest-kaizo-stars/list/legacy" target="_blank" rel="noreferrer">
            Legacy page
          </a>{" "}
          keeps stars that were taken off, for cheese, nerfs or an invalid start.
        </p>
      </section>
    </>
  );
}

import {
  BINGO_LEVELS, bingoLines, GAMES, inWholeTiers, soloHacks, squareLabel, squareText, starFits,
  type BingoCard, type BingoLevel, type BingoSquare, type MyBingo, type StarSummary,
} from "@kaizo/shared";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../../auth";
import { QueryView } from "../../components";
import { plural, starTitle } from "../../format";
import { Countdown } from "../../games/events";
import { LoginHint, MyBoard } from "../../games/MyBoard";
import { monthName, useBingo } from "../../games/monthly";
import { PlayerLink } from "../../games/PlayerLink";
import { StarLines } from "../../games/StarLines";

export const LEVEL_NAME: Record<BingoLevel, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
const TIERS: Record<BingoLevel, string> = { easy: "tiers 1 and 2", medium: "tiers 2 to 5", hard: "tier 5 and up" };

/** Where to go for a square that isn't about one star. */
const PLACE: Partial<Record<BingoSquare["type"], { to: string; name: string }>> = {
  guessScore: { to: "/games/guess", name: "Guess the Tier" },
  guessDays: { to: "/games/guess", name: "Guess the Tier" },
  guessPerfect: { to: "/games/guess", name: "Guess the Tier" },
  stake: { to: "/games/bounties", name: "Bounties" },
  publish: { to: "/games/packs/new", name: "Make a pack" },
  pack: { to: "/games/packs", name: "Star packs" },
  daily: { to: "/games/star", name: "Daily and weekly stars" },
  weekly: { to: "/games/star", name: "Daily and weekly stars" },
  boss: { to: "/games/bowser", name: "Bowser" },
};

export function BingoPage() {
  const { month, mine } = useBingo();
  const [params, setParams] = useSearchParams();
  const level = BINGO_LEVELS.find((l) => l === params.get("card")) ?? "easy";
  const { line, full } = GAMES.rewards.bingo;
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Bingo</h1>
      <QueryView query={month}>
        {(b) => {
          const card = b.cards.find((x) => x.level === level)!;
          return (
            <>
              <p className="event-intro">
                {monthName(b.month)}, <Countdown event={{ endsAt: `${b.until}T00:00:00.000Z` }} />. Everyone has the same three cards. Clears you submit with their date tick
                the squares they fit. You can play all three.
              </p>
              <div className="tabs pack-filters" role="group" aria-label="Which card">
                {BINGO_LEVELS.map((l) => (
                  <button key={l} className={l === level ? "tab active" : "tab"} aria-pressed={l === level} onClick={() => setParams(l === "easy" ? {} : { card: l }, { replace: true })}>
                    {LEVEL_NAME[l]}
                  </button>
                ))}
              </div>
              <p className="muted">
                Only clears from {TIERS[level]} count on this card. A line pays {line[level].coins} coins and {line[level].points} season points, the whole card{" "}
                {full.coins} and {full.points} more.
              </p>
              <LoginHint path="/games/bingo" />
              <Card key={level} card={card} ticks={mine.data?.[level] ?? {}} />
              <Lines card={card} />
              <p className="muted event-intro">You have until the 3rd of next month to submit what you cleared this month.</p>
            </>
          );
        }}
      </QueryView>
    </>
  );
}

function Card({ card, ticks }: { card: BingoCard; ticks: MyBingo[BingoLevel] }) {
  const [open, setOpen] = useState<number | null>(null);
  // The free square is ticked for everyone, also when you're logged out.
  const ticked = new Map(card.squares.flatMap((s, i) => (ticks[i] || s.type === "free" ? [[i, ticks[i] ?? []] as const] : [])));
  const inLine = new Set(bingoLines(ticked).flatMap((l) => l.squares));
  return (
    <div className="bingo">
      <div className="bingo-card" role="group" aria-label={`${LEVEL_NAME[card.level]} card, five rows of five`}>
        {card.squares.map((s, i) => (
          <button
            key={i}
            className={`bingo-square${ticked.has(i) ? " ticked" : ""}${inLine.has(i) ? " in-line" : ""}`}
            aria-pressed={open === i}
            aria-label={`${squareLabel(s)}${ticked.has(i) ? ", ticked" : ""}`}
            onClick={() => setOpen(open === i ? null : i)}
          >
            {squareLabel(s)}
          </button>
        ))}
      </div>
      <div className="bingo-about" aria-live="polite">
        {open === null ? <p className="muted">Pick a square to see what fits it.</p> : <About key={open} card={card} square={card.squares[open]!} by={ticked.get(open)} />}
      </div>
    </div>
  );
}

/** What a square asks for: what ticked it, or how to. */
function About({ card, square, by }: { card: BingoCard; square: BingoSquare; by: MyBingo[BingoLevel][number] | undefined }) {
  const place = PLACE[square.type];
  return (
    <>
      <h2>{squareLabel(square)}</h2>
      <p>{squareText(square)}</p>
      {by ? (
        square.type !== "free" && (
          <p>
            <strong>Ticked</strong>
            {by.length > 0 && " with "}
            {by.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ", "}
                <Link to={`/stars/${s.slug}`}>{starTitle(s)}</Link>
              </span>
            ))}
          </p>
        )
      ) : place ? (
        <p>
          <Link to={place.to}>{place.name}</Link>
        </p>
      ) : (
        <MyBoard>{(list, clears) => <Fitting card={card} square={square} list={list} clears={clears} />}</MyBoard>
      )}
    </>
  );
}

/** Stars you haven't cleared that would tick a square, the most cleared first. */
function Fitting({ card, square, list, clears }: { card: BingoCard; square: BingoSquare; list: StarSummary[]; clears: StarSummary[] }) {
  const cleared = useMemo(() => new Set(clears.map((s) => s.id)), [clears]);
  const fits = useMemo(() => {
    const solo = soloHacks(list);
    return list
      .filter((s) => !cleared.has(s.id) && inWholeTiers(s.tier, GAMES.bingo.levels[card.level]) && starFits(square, s, solo, clears))
      .sort((a, b) => b.clearCount - a.clearCount);
  }, [card.level, square, list, clears, cleared]);
  const { me } = useAuth();
  if (starFits(square, list[0]!, new Set(), []) === null) return null; // several clears, or votes: any star does
  if (!fits.length) return <p className="muted">{me ? "No star you haven’t cleared fits it." : "No star fits it."}</p>;
  return (
    <>
      <p className="muted">{plural(fits.length, "star")} would tick it:</p>
      <StarLines stars={fits} cleared={cleared} />
    </>
  );
}

function Lines({ card }: { card: BingoCard }) {
  return (
    <section>
      <h2>Who has lines</h2>
      {card.players.length === 0 ? (
        <p className="muted">Nobody yet on this card.</p>
      ) : (
        <ul className="plain records">
          {card.players.map((p) => (
            <li key={p.player.slug}>
              <PlayerLink player={p.player} /> <span className="muted">{p.ticks === 25 ? "full card" : plural(p.lines, "line")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

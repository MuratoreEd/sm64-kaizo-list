import { ALPHABET, alphabetBoard, formatPoints, GAMES, starLetters, type StarSummary } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { formatTier, plural, starTitle, tierName } from "../../format";
import { LoginHint, MyBoard } from "../../games/MyBoard";
import { Ranking } from "../../games/Ranking";
import { StarLines } from "../../games/StarLines";
import { tierStyle } from "../../tiers";

export function AlphabetPage() {
  const ranking = useQuery({ queryKey: ["games", "alphabet"], queryFn: api.games.alphabet, retry: false });
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Alphabet</h1>
      <p className="event-intro">
        Clear a star for every letter from A to Z. A star fits a letter if its name or its level’s name starts with it, and it can fill both. All your
        clears count, and each letter shows your hardest one. A new letter pays {GAMES.rewards.letter.coins} coins if you submit the clear with its date.
      </p>
      <LoginHint path="/games/alphabet" />
      <MyBoard>{(list, clears) => <Board list={list} clears={clears} />}</MyBoard>
      <Ranking
        query={ranking}
        outOf={ALPHABET.length}
        score={{ label: "Letters", of: (e) => e.letters }}
        detail={{ label: "Points", of: (e) => formatPoints(e.points) }}
      />
      <p className="muted small-inline">Points are what the stars shown for each letter are worth together. They decide between players with as many letters.</p>
    </>
  );
}

function Board({ list, clears }: { list: StarSummary[]; clears: StarSummary[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const board = useMemo(() => alphabetBoard(clears), [clears]);
  const cleared = useMemo(() => new Set(clears.map((s) => s.id)), [clears]);
  /** The stars that fit each letter, easiest first. */
  const fitting = useMemo(() => {
    const by = new Map<string, StarSummary[]>(ALPHABET.map((l) => [l, []]));
    for (const s of [...list].sort((a, b) => a.tier - b.tier || b.clearCount - a.clearCount)) for (const l of starLetters(s)) by.get(l)!.push(s);
    return by;
  }, [list]);
  return (
    <section>
      <h2>
        {board.stars.size} of {ALPHABET.length} letters
      </h2>
      <div className="alphabet">
        {ALPHABET.map((l) => {
          const star = board.stars.get(l);
          const stars = fitting.get(l)!;
          return (
            <Fragment key={l}>
              <button
                className={`letter${star ? " filled" : ""}`}
                style={star && tierStyle(star.tier)}
                aria-expanded={open === l}
                onClick={() => setOpen(open === l ? null : l)}
              >
                <span className="letter-head">
                  <span className="letter-name">{l}</span>
                  {star && (
                    <span className="tier-num" title={tierName(star.tier)}>
                      {formatTier(star.tier)}
                    </span>
                  )}
                </span>
                <span className="letter-star">{star ? starTitle(star) : stars.length === 1 ? "1 star fits" : `${plural(stars.length, "star")} fit`}</span>
              </button>
              {open === l && (
                <section className="letter-stars" aria-label={`Stars for ${l}`}>
                  <h3>Stars for {l}, easiest first</h3>
                  {stars.length ? <StarLines stars={stars} cleared={cleared} /> : <p className="muted">No star on the list starts with {l} right now.</p>}
                </section>
              )}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

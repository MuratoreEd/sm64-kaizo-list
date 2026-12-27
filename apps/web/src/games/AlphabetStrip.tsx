import { ALPHABET, alphabetBoard, type StarSummary } from "@kaizo/shared";
import { Link } from "react-router";
import { useFeature } from "../features";
import { starTitle, tierName } from "../format";
import { tierStyle } from "../tiers";

/** A player's alphabet in one line, for their page. */
export function AlphabetStrip({ clears }: { clears: Pick<StarSummary, "stage" | "name" | "tier">[] }) {
  const games = useFeature("games");
  if (!games || clears.length === 0) return null;
  const board = alphabetBoard(clears);
  return (
    <div className="alphabet-strip">
      <p>
        <Link to="/games/alphabet">Alphabet</Link>: {board.stars.size} of {ALPHABET.length} letters
      </p>
      <div aria-hidden>
        {ALPHABET.map((l) => {
          const star = board.stars.get(l);
          return (
            <span key={l} className={star ? "filled" : undefined} style={star && tierStyle(star.tier)} title={star && `${starTitle(star)}, ${tierName(star.tier)}`}>
              {l}
            </span>
          );
        })}
      </div>
    </div>
  );
}

import { GAMES, guessReward, guessShareText, type GuessAnswer, type GuessDay } from "@kaizo/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { rememberReturnPath, useAuth } from "../../auth";
import { QueryView } from "../../components";
import { formatTier, plural, starTitle, tierName } from "../../format";
import { useGuessDay } from "../../games/guess";
import { tierStyle } from "../../tiers";

export function GuessPage() {
  const { query, answers, add } = useGuessDay();
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Guess the Tier</h1>
      <QueryView query={query}>
        {(day) =>
          day.rounds.length === 0 ? (
            <p>There are no clips today. Come back tomorrow.</p>
          ) : (
            // A new day starts over.
            <Play key={day.day} day={day} answers={answers} onAnswer={add} />
          )
        }
      </QueryView>
    </>
  );
}

function Play({ day, answers, onAnswer }: { day: GuessDay; answers: GuessAnswer[]; onAnswer: (a: GuessAnswer) => void }) {
  const firstOpen = day.rounds.find((r) => !answers.some((a) => a.round === r.round))?.round ?? null;
  // Stays on a clip after its answer, until "Next clip".
  const [at, setAt] = useState(firstOpen);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [at]);
  const go = (round: number | null) => {
    moved.current = true;
    setAt(round);
  };
  const clip = day.rounds.find((r) => r.round === at);
  if (!clip) return <Result day={day} answers={answers} heading={heading} />;
  const answer = answers.find((a) => a.round === clip.round);
  return (
    <>
      <p className="event-intro">
        Watch each clear and guess the star’s tier. The exact tier is worth {GAMES.guess.perfect} points, and each step you’re off costs{" "}
        {GAMES.guess.perStep}. Everyone gets the same {day.rounds.length} clips, and new ones come at midnight UTC.
      </p>
      <section className="guess">
        <h2 ref={heading} tabIndex={-1}>
          Clip {clip.round} of {day.rounds.length}
        </h2>
        <div className="video">
          <iframe
            key={clip.videoId}
            src={`https://www.youtube-nocookie.com/embed/${clip.videoId}`}
            title={`Clip ${clip.round}`}
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
        {answer ? (
          <Answer answer={answer} last={firstOpen === null} onNext={() => go(firstOpen)} />
        ) : (
          <GuessForm key={clip.round} day={day} round={clip.round} onAnswer={onAnswer} />
        )}
      </section>
    </>
  );
}

function GuessForm({ day, round, onAnswer }: { day: GuessDay; round: number; onAnswer: (a: GuessAnswer) => void }) {
  const [tier, setTier] = useState(Math.ceil(day.topTier / 2));
  const send = useMutation({ mutationFn: () => api.games.guess(day.day, round, tier), onSuccess: onAnswer });
  return (
    <form
      className="guess-form"
      style={tierStyle(tier)}
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <label htmlFor="guess-tier">Your guess</label>
      <output htmlFor="guess-tier" className="guess-tier">
        {tierName(tier)}
      </output>
      <input id="guess-tier" type="range" min={1} max={day.topTier} value={tier} aria-valuetext={tierName(tier)} onChange={(e) => setTier(Number(e.target.value))} />
      <div className="guess-scale muted" aria-hidden>
        <span>{tierName(1)}</span>
        <span>{tierName(day.topTier)}</span>
      </div>
      <button disabled={send.isPending}>Guess</button>
      {send.isError && (
        <p className="error" role="alert">
          {send.error.message}
        </p>
      )}
    </form>
  );
}

function off(a: GuessAnswer) {
  const by = Math.abs(a.guess - a.tier);
  return by === 0 ? "exactly right" : `${plural(by, "step")} too ${a.guess > a.tier ? "high" : "low"}`;
}

function Answer({ answer: a, last, onNext }: { answer: GuessAnswer; last: boolean; onNext: () => void }) {
  return (
    <div className="guess-answer" role="status">
      <p className="guess-real" style={tierStyle(a.tier)}>
        It’s <span className="tier-chip">{tierName(a.tier)}</span> <strong>{plural(a.score, "point")}</strong>
      </p>
      <p>
        You guessed {tierName(a.guess)}, {off(a)}.{a.guesses > 1 && ` The average of ${a.guesses} guesses is ${tierName(a.average)}.`}
      </p>
      <p>
        The star is <Link to={`/stars/${a.star.slug}`}>{starTitle(a.star)}</Link>.
      </p>
      <button onClick={onNext}>{last ? "See your result" : "Next clip"}</button>
    </div>
  );
}

function Result({ day, answers, heading }: { day: GuessDay; answers: GuessAnswer[]; heading: React.RefObject<HTMLHeadingElement | null> }) {
  const { me } = useAuth();
  const total = answers.reduce((sum, a) => sum + a.score, 0);
  const reward = guessReward(total);
  return (
    <section>
      <h2 ref={heading} tabIndex={-1}>
        You scored {total} of {answers.length * GAMES.guess.perfect}
      </h2>
      {me ? (
        reward.coins > 0 && (
          <p>
            That’s worth {plural(reward.coins, "coin")}
            {reward.points > 0 && ` and ${plural(reward.points, "season point")}`}.
          </p>
        )
      ) : (
        <p>
          <Link to="/login" onClick={() => rememberReturnPath("/games/guess")}>
            Log in
          </Link>{" "}
          before you play to get coins for your score.
        </p>
      )}
      <Share text={guessShareText(day.day, answers.map((a) => a.score))} />
      <ul className="plain star-lines guess-lines">
        {answers.map((a) => (
          <li key={a.round} style={tierStyle(a.tier)}>
            <span className="tier-num" title={tierName(a.tier)}>
              {formatTier(a.tier)}
            </span>
            <span className="star-line-name">
              <Link to={`/stars/${a.star.slug}`}>{starTitle(a.star)}</Link>{" "}
              <span className="muted">
                you guessed {tierName(a.guess)}
                {a.guesses > 1 && `, the average is ${tierName(a.average)}`}
              </span>
            </span>
            <span className="star-line-facts">{a.score}</span>
          </li>
        ))}
      </ul>
      <p className="muted">New clips at midnight UTC.</p>
    </section>
  );
}

function Share({ text }: { text: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="guess-share">
      <pre>{text}</pre>
      <p className="row">
        <button onClick={copy}>Copy result</button>
        <span className="muted" role="status">
          {state === "copied" ? "Copied. It doesn’t give any answers away." : state === "failed" ? "Couldn’t copy. Select the text above instead." : ""}
        </span>
      </p>
    </div>
  );
}

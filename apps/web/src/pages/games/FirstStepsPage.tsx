import { GAMES, TIER_STEPS, videoStart, youtubeId, type FirstStep, type MyFirstSteps, type StarterStar } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { rememberReturnPath, useAuth } from "../../auth";
import { QueryView } from "../../components";
import { plural, starTitle } from "../../format";
import { useFirstSteps } from "../../games/firstSteps";
import { StarLines } from "../../games/StarLines";
import { useMyPlayer } from "../../useMyClears";
import { VideoEmbed } from "../../video";

const NEED = GAMES.firstSteps.starters;
const PAY = GAMES.rewards.steps;
const TITLE: Record<FirstStep, string> = {
  setup: "Get set up",
  watch: "See what a clear looks like",
  one: "Your first kaizo star",
  three: "Three starter stars",
  six: "Six starter stars",
  listed: "On the list",
  voted: "Have your say",
};

export function FirstStepsPage() {
  const path = useFirstSteps();
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>First Steps</h1>
      <p className="event-intro">
        Kaizo stars are Super Mario 64 stars built to be very hard, in fan-made versions of the game called hacks. This path takes you from never having
        beaten one to having your name on the list. There’s no time limit.
      </p>
      <QueryView query={path.starters}>
        {(starters) =>
          starters.length === 0 ? (
            <p>The mods are still choosing the stars for this. Come back soon.</p>
          ) : path.loading ? (
            <p className="muted">Loading…</p>
          ) : (
            <Path stars={starters} {...path} />
          )
        }
      </QueryView>
    </>
  );
}

function Path({ stars, steps, done, tick, progress }: Omit<ReturnType<typeof useFirstSteps>, "starters" | "loading"> & { stars: StarterStar[] }) {
  const current = steps.find((s) => !done.has(s)) ?? null;
  // Follows your progress until you open another step yourself.
  const [picked, setPicked] = useState<FirstStep | "none" | null>(null);
  const open = picked ?? current;
  // The button that ticks a step goes away with it, so focus moves on to the next step.
  const openStep = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    openStep.current?.focus();
  }, [open]);
  const finish = (step: "setup" | "watch") => {
    moved.current = true;
    tick(step);
    setPicked(null);
  };
  const body: Record<FirstStep, () => ReactNode> = {
    setup: () => (
      <>
        <p>
          You need an emulator (a program that plays N64 games), your own copy of Super Mario 64, and a hack to play.{" "}
          <Link to="/resources#getting-started">Getting set up</Link> has what to download and how to put it together.
        </p>
        {!done.has("setup") && <button onClick={() => finish("setup")}>I’m set up</button>}
      </>
    ),
    watch: () => (
      <>
        <p>A clear is one video of someone getting the star, from start to finish. Watch any of these to see what you’re in for.</p>
        <Videos stars={stars} />
        {!done.has("watch") && <button onClick={() => finish("watch")}>I’ve watched one</button>}
      </>
    ),
    one: () => <StarterStep need={NEED.one} stars={stars} progress={progress} />,
    three: () => <StarterStep need={NEED.three} stars={stars} progress={progress} />,
    six: () => <StarterStep need={NEED.six} stars={stars} progress={progress} />,
    listed: () => <ListedStep starters={stars} pending={progress.pending} />,
    voted: () => <VoteStep />,
  };
  const state = (step: FirstStep) => {
    if (done.has(step)) return "Done";
    if (step === "one" || step === "three" || step === "six") return NEED[step] > 1 ? `${progress.starters.length} of ${NEED[step]}` : "";
    return "";
  };
  return (
    <>
      {current === null ? (
        <p>
          <strong>You’ve done every step.</strong> For what to play next, try <Link to="/games/stairs">Endless Stairs</Link>.
        </p>
      ) : (
        <p className="muted event-intro">
          From step 3 on, each step pays {PAY.step} coins, and finishing them all pays {PAY.finish} more and a badge. Add the date when you submit a clear, or
          it won’t count for those.
        </p>
      )}
      <ol className="path">
        {steps.map((step, i) => (
          <li key={step}>
            <h2>
              <button ref={open === step ? openStep : undefined} className="path-step" aria-expanded={open === step} aria-controls={`step-${step}`} onClick={() => setPicked(open === step ? "none" : step)}>
                <span className="path-num" aria-hidden={done.has(step)}>
                  {done.has(step) ? "✓" : i + 1}
                </span>
                <span className="path-name">{TITLE[step]}</span>
                <span className="path-state">{state(step)}</span>
              </button>
            </h2>
            <div id={`step-${step}`} className="path-body" hidden={open !== step}>
              {open === step && body[step]()}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function Videos({ stars }: { stars: StarterStar[] }) {
  const clips = stars
    .filter((s) => s.videoUrl && youtubeId(s.videoUrl))
    // Videos of just the star first; the others start partway into a long run.
    .sort((a, b) => Number(videoStart(a.videoUrl!) > 0) - Number(videoStart(b.videoUrl!) > 0))
    .slice(0, GAMES.firstSteps.videos);
  const [at, setAt] = useState(0);
  const clip = clips[at];
  if (!clip) return null;
  return (
    <>
      <div className="row path-videos">
        {clips.map((s, i) => (
          <button key={s.id} className="secondary small" aria-pressed={i === at} onClick={() => setAt(i)}>
            {starTitle(s)}
          </button>
        ))}
      </div>
      <VideoEmbed key={clip.id} url={clip.videoUrl!} start={videoStart(clip.videoUrl!)} title={`A clear of ${starTitle(clip)}`} />
    </>
  );
}

function StarterStep({ need, stars, progress }: { need: number; stars: StarterStar[]; progress: MyFirstSteps }) {
  const { me } = useAuth();
  const waiting = stars.filter((s) => progress.pending.includes(s.id)).length;
  return (
    <>
      <p>
        {need === 1
          ? "Pick any star here, the easiest ones are at the top. Expect it to take many tries: that’s normal. Record yourself, then submit the video and a mod will check it."
          : `Clear any ${need} of these. The ones you’ve already done count. Stuck on one? Try another.`}
      </p>
      {waiting > 0 && <p role="status">{plural(waiting, "clear")} waiting for a mod to check.</p>}
      {!me && (
        <p>
          You can start playing right away.{" "}
          <Link to="/login" onClick={() => rememberReturnPath("/games/first-steps")}>
            Log in
          </Link>{" "}
          when you have a clear to submit.
        </p>
      )}
      <ul className="plain starter-list">
        {stars.map((s) => (
          <Starter key={s.id} star={s} state={progress.starters.includes(s.id) ? "cleared" : progress.pending.includes(s.id) ? "waiting" : "open"} />
        ))}
      </ul>
    </>
  );
}

function Starter({ star, state }: { star: StarterStar; state: "cleared" | "waiting" | "open" }) {
  const { me } = useAuth();
  return (
    <li>
      <div>
        <p>
          <Link to={`/stars/${star.slug}`}>{starTitle(star)}</Link>
        </p>
        <p className="muted">In {star.hacks.map((h) => h.name ?? h.abbreviation).join(" / ")}</p>
        {star.howTo && <p>How to get there: {star.howTo}</p>}
        <p className="starter-links">
          {star.downloads.map((d) => (
            <a key={d.url} href={d.url} target="_blank" rel="noreferrer">
              Download {d.name}
            </a>
          ))}
          {star.videoUrl && (
            <a href={star.videoUrl} target="_blank" rel="noreferrer">
              Watch a clear
            </a>
          )}
        </p>
      </div>
      {state === "cleared" ? (
        <strong>Cleared</strong>
      ) : state === "waiting" ? (
        <span className="muted">Waiting for a mod</span>
      ) : (
        me && (
          <Link className="button secondary" to={`/submit?star=${star.slug}`} aria-label={`Submit a clear of ${starTitle(star)}`}>
            Submit
          </Link>
        )
      )}
    </li>
  );
}

function ListedStep({ starters, pending }: { starters: StarterStar[]; pending: number[] }) {
  const query = useQuery({ queryKey: ["stars"], queryFn: api.stars });
  const player = useMyPlayer();
  const cleared = new Set(player.data?.records.map((r) => r.star.id));
  const starterIds = new Set(starters.map((s) => s.id));
  return (
    <>
      <p>
        Now for a star that’s on <Link to="/">the list</Link>. It ranks the hardest stars by tier, and tier 1 is where it starts. Any star on it counts, and
        these are the tier 1 stars most players have cleared.
      </p>
      {pending.some((id) => !starterIds.has(id)) && <p role="status">Your clear is waiting for a mod to check.</p>}
      <QueryView query={query}>
        {(list) => (
          <StarLines
            stars={list
              .filter((s) => s.tier <= TIER_STEPS && !starterIds.has(s.id))
              .sort((a, b) => b.clearCount - a.clearCount)
              .slice(0, GAMES.firstSteps.suggestions)}
            cleared={cleared}
          />
        )}
      </QueryView>
    </>
  );
}

function VoteStep() {
  const player = useMyPlayer();
  const clears = player.data?.records ?? [];
  return (
    <>
      <p>
        Players decide the tiers by voting. Once you’ve cleared a star on the list you can say how hard it was, on the star’s page or while you submit it.
      </p>
      {clears.length > 0 && (
        <p>
          Vote on{" "}
          {clears.slice(0, 3).map((r, i) => (
            <span key={r.id}>
              {i > 0 && " or "}
              <Link to={`/stars/${r.star.slug}`}>{starTitle(r.star)}</Link>
            </span>
          ))}
          .
        </p>
      )}
    </>
  );
}

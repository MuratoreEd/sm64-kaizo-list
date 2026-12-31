import { alphabetBoard, ALPHABET, BINGO_LEVELS, bingoLines, stairs, type StarEvent } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { useAuth } from "../../auth";
import { formatTier, ordinal, plural, starTitle, tierName } from "../../format";
import { FirstStepsHint, useFirstSteps } from "../../games/firstSteps";
import { useBounties } from "../../games/bounties";
import { clearedBy, Countdown, EventAction, slotName, useEvents, useMyGames } from "../../games/events";
import { useDuels } from "../../games/duels";
import { useGuessDay } from "../../games/guess";
import { formatCount, healthLeft, monthName, useBingo, useBoss } from "../../games/monthly";
import { usePacks } from "../../games/packs";
import { tierStyle } from "../../tiers";
import { useMyPlayer } from "../../useMyClears";

/** The Games tab: what's on now, then the games that are always open. */
export function GamesPage() {
  const { me } = useAuth();
  const events = useEvents();
  const mine = useMyGames();
  const daily = events.data?.current.filter((e) => e.kind === "daily") ?? [];
  const weekly = events.data?.current.filter((e) => e.kind === "weekly") ?? [];
  const season = mine.data?.season;
  return (
    <>
      <div className="row spread games-head">
        <h1>Games</h1>
        {me && mine.data && season && (
          <p>
            <Link to="/account?tab=coins">{plural(mine.data.coins, "coin")}</Link>
            {" · "}
            <Link to="/games/season">{season.rank ? `${ordinal(season.rank)} this season` : "no season points yet"}</Link>
          </p>
        )}
      </div>
      <Newcomer />
      {/* Hidden when it can't load: the rest of the page still works. */}
      {events.isPending ? (
        <p className="muted">Loading…</p>
      ) : (
        <section>
            <h2>On now</h2>
            <ul className="plain games-list">
              {daily.map((e) => (
                <EventRow key={e.id} event={e} label="Today" />
              ))}
              {weekly.map((e) => (
                <EventRow key={e.id} event={e} label={`This week, ${slotName[e.slot].toLowerCase()}`} />
              ))}
              <BossRow />
              <DuelsRow />
              <GuessRow />
              <BingoRow />
              <BountyRow />
            </ul>
            {(daily.length > 0 || weekly.length > 0) && (
              <p>
                <Link to="/games/star">How the daily and weekly stars work, and past ones</Link>
              </p>
            )}
          </section>
      )}
      <section>
        <h2>Any time</h2>
        <ul className="plain games-list">
          <GameRow to="/games/roulette" name="Star roulette">
            Can’t decide what to play? Spin for a random star.
          </GameRow>
          <CollectionRows />
          <PacksRow />
          <FirstStepsRow />
          {events.isSuccess && (
            <GameRow to="/games/season" name="Season board">
              Who has the most season points this quarter.
            </GameRow>
          )}
          <GameRow to="/games/shop" name="Coin shop">
            Caps, a title and a backdrop for your player page.
          </GameRow>
        </ul>
      </section>
    </>
  );
}

// These hide when they can't load, like the stars above.

function GuessRow() {
  const { day, answers } = useGuessDay();
  if (!day?.rounds.length) return null;
  const left = day.rounds.length - answers.length;
  const score = answers.reduce((sum, a) => sum + a.score, 0);
  return (
    <GameRow to="/games/guess" name="Guess the Tier">
      Today’s {day.rounds.length} clips · {left === 0 ? `you scored ${score}` : answers.length === 0 ? "not played" : `${left} to go`}
    </GameRow>
  );
}

function BossRow() {
  const { data } = useBoss();
  if (!data) return null;
  return (
    <GameRow to="/games/bowser" name="Bowser">
      {data.defeatedAt
        ? `Beaten this month by ${plural(data.players, "player")}`
        : `${formatCount(healthLeft(data))} of ${formatCount(data.hp)} health left · ${data.players ? `${plural(data.players, "player")} in` : "nobody has hit him yet"}`}
    </GameRow>
  );
}

function BingoRow() {
  const { month, mine } = useBingo();
  if (!month.data) return null;
  const lines = mine.data ? BINGO_LEVELS.reduce((sum, l) => sum + bingoLines(new Set(Object.keys(mine.data[l]).map(Number))).length, 0) : 0;
  return (
    <GameRow to="/games/bingo" name="Bingo">
      {monthName(month.data.month)}’s three cards{lines > 0 ? ` · you have ${plural(lines, "line")}` : ""}
    </GameRow>
  );
}

/** Your turn first: the site has no other way to tell you. */
function DuelsRow() {
  const { data } = useDuels();
  const { me } = useAuth();
  if (!data) return null;
  const todo = data.mine.filter((d) => d.turn);
  const next = todo.find((d) => d.turn !== "play") ?? todo[0];
  const other = next && (next.challenger.slug === me?.player?.slug ? next.opponent : next.challenger).displayName;
  return (
    <GameRow to={next ? `/games/duels/${next.id}` : "/games/duels"} name="Duels">
      {next
        ? `${next.turn === "answer" ? `${other} has challenged you` : next.turn === "pick" ? `Your turn to pick against ${other}` : `You have a star to clear against ${other}`}${todo.length > 1 ? `, and ${todo.length - 1} more` : ""}`
        : data.mine.length
          ? `${data.mine.length} running`
          : "Set another player a star, and clear the one they set you."}
    </GameRow>
  );
}

function BountyRow() {
  const { data } = useBounties();
  if (!data) return null;
  return (
    <GameRow to="/games/bounties" name="Bounties">
      {data.open.length ? `${data.open.length} open · best pot ${data.open[0]!.pot} coins` : "Put coins on a star you want to see cleared."}
    </GameRow>
  );
}

/** The way in for someone with nothing on the list yet. */
function Newcomer() {
  const { me, loading } = useAuth();
  const player = useMyPlayer();
  if (loading || (me?.player && player.data?.records.length !== 0)) return null;
  return <FirstStepsHint />;
}

function FirstStepsRow() {
  const { starters, done, steps } = useFirstSteps();
  if (!starters.data?.length) return null;
  return (
    <GameRow to="/games/first-steps" name="First Steps">
      {done.size === steps.length ? "You’ve done every step." : done.size > 0 ? `${done.size} of ${steps.length} steps` : "Never beaten a kaizo star? Seven steps to your first one on the list."}
    </GameRow>
  );
}

function PacksRow() {
  const packs = usePacks();
  const player = useMyPlayer();
  if (!packs.data) return null;
  const cleared = new Set(player.data?.records.map((r) => r.star.id));
  const finished = packs.data.filter((p) => p.stars.length > 0 && p.stars.every((id) => cleared.has(id))).length;
  return (
    <GameRow to="/games/packs" name="Star packs">
      {packs.data.length === 0
        ? "Themed sets of stars, put together by players."
        : `${plural(packs.data.length, "pack")} made by players${finished ? ` · you’ve finished ${finished}` : ""}`}
    </GameRow>
  );
}

/** The alphabet and the stairs, with your progress once you have clears. */
function CollectionRows() {
  const player = useMyPlayer();
  const clears = player.data?.records.map((r) => r.star) ?? [];
  const list = useQuery({ queryKey: ["stars"], queryFn: api.stars, enabled: clears.length > 0 });
  const board = alphabetBoard(clears);
  const mine = clears.length > 0 && list.data ? stairs(clears.map((s) => s.tier), list.data.map((s) => s.tier)) : null;
  return (
    <>
      <GameRow to="/games/stairs" name="Endless Stairs">
        {mine
          ? `${mine.lit.size} of ${mine.steps.length} steps${mine.next === null ? "" : ` · next: ${tierName(mine.next)}`}`
          : "One step for every tier. Clear a star to light its step."}
      </GameRow>
      <GameRow to="/games/alphabet" name="Alphabet">
        {clears.length > 0
          ? `${board.stars.size} of ${ALPHABET.length} letters${board.missing.length ? ` · missing ${board.missing.join(" ")}` : ""}`
          : "Clear a star for every letter from A to Z."}
      </GameRow>
    </>
  );
}

function EventRow({ event, label }: { event: StarEvent; label: string }) {
  return (
    <li className="game-row event-row" style={tierStyle(event.star.tier)}>
      <span className="game-label">{label}</span>
      <span className="game-main">
        <span className="tier-num" title={tierName(event.star.tier)}>
          {formatTier(event.star.tier)}
        </span>{" "}
        <Link to={`/stars/${event.star.slug}`}>{starTitle(event.star)}</Link>
      </span>
      <span className="game-facts muted">
        <Countdown event={event} /> · {clearedBy(event)}
      </span>
      <span className="game-action">
        <EventAction event={event} />
      </span>
    </li>
  );
}

function GameRow({ to, name, children }: { to: string; name: string; children: ReactNode }) {
  return (
    <li className="game-row">
      <Link to={to} className="game-label">
        {name}
      </Link>
      <span className="game-wide muted">{children}</span>
    </li>
  );
}

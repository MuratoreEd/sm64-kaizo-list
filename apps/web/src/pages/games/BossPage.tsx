import { GAMES, type BossBoard, type BossFight } from "@kaizo/shared";
import { Link } from "react-router";
import { QueryView } from "../../components";
import { formatTier, plural, starTitle, tierName } from "../../format";
import { Countdown, formatDay } from "../../games/events";
import { formatCount, HealthBar, healthLeft, monthName, useBoss } from "../../games/monthly";
import { PlayerLink } from "../../games/PlayerLink";
import { tierStyle } from "../../tiers";

export function BossPage() {
  const query = useBoss();
  const { hit, win } = GAMES.rewards.boss;
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Bowser</h1>
      <p className="event-intro">
        Everyone fights him together, and there’s a new fight each month. Every clear you submit with its date hits him. How hard depends on your own level, so
        your first clear hits as hard as a tier 8 from a veteran.
      </p>
      <QueryView query={query}>
        {(boss) => (
          <>
            <Fight boss={boss} />
            <section>
              <h2>Latest hits</h2>
              {boss.hits.length === 0 ? <p className="muted">Nobody has hit him yet this month.</p> : <Hits hits={boss.hits} />}
            </section>
            <section className="event-intro">
              <h2>How it works</h2>
              <ul>
                <li>
                  A star at your level does {GAMES.boss.damage}. One two tiers above it does twice that, one two tiers below does half. It’s always between{" "}
                  {GAMES.boss.minDamage} and {GAMES.boss.maxDamage}.
                </li>
                <li>
                  Beating the <Link to="/games/star">daily or weekly star</Link> again hits for half.
                </li>
                <li>
                  One player can take at most a quarter of his health, and a full hack lands its {GAMES.boss.hitsPerSubmission} best hits.
                </li>
                <li>
                  Hitting him gives you {hit.points} season points. If he falls, everyone who hit him before that gets {win.coins} coins, {win.points} more points, a
                  badge and his key for your name.
                </li>
              </ul>
            </section>
            {boss.past.length > 0 && <Past fights={boss.past} />}
          </>
        )}
      </QueryView>
    </>
  );
}

function Fight({ boss }: { boss: BossBoard }) {
  return (
    <section className="boss-fight">
      <h2>{monthName(boss.month)}</h2>
      <HealthBar fight={boss} />
      <p className="boss-facts">
        {boss.defeatedAt ? (
          <>
            <strong>Beaten on {formatDay(boss.defeatedAt)}</strong> by {plural(boss.players, "player")}. The next fight starts on {formatDay(boss.until)}.
          </>
        ) : (
          <>
            <strong>{formatCount(healthLeft(boss))}</strong> of {formatCount(boss.hp)} left · {boss.players ? plural(boss.players, "player") : "nobody"} in ·{" "}
            <Countdown event={{ endsAt: `${boss.until}T00:00:00.000Z` }} />
          </>
        )}
      </p>
    </section>
  );
}

function Hits({ hits }: { hits: BossBoard["hits"] }) {
  return (
    <ul className="plain star-lines">
      {hits.map((h, i) => (
        <li key={i} style={tierStyle(h.star.tier)}>
          <span className="tier-num" title={tierName(h.star.tier)}>
            {formatTier(h.star.tier)}
          </span>
          <span className="star-line-name">
            <PlayerLink player={h.player} /> {h.repeat ? "beat" : "cleared"} <Link to={`/stars/${h.star.slug}`}>{starTitle(h.star)}</Link>
            {h.repeat && " again"} <span className="muted">{formatDay(h.at)}</span>
          </span>
          <span className="star-line-facts">{h.damage > 0 ? <strong>{h.damage}</strong> : <span className="muted">did their share</span>}</span>
        </li>
      ))}
    </ul>
  );
}

function Past({ fights }: { fights: BossFight[] }) {
  return (
    <section>
      <h2>Past fights</h2>
      <ul className="plain history">
        {fights.map((f) => (
          <li key={f.month}>
            <strong>{monthName(f.month)}</strong>: {f.defeatedAt ? "beaten" : "got away"}, with {formatCount(Math.min(f.damage, f.hp))} of {formatCount(f.hp)} damage by{" "}
            {plural(f.players, "player")}
          </li>
        ))}
      </ul>
    </section>
  );
}

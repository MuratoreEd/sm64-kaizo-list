import { capItem, CAPS, GAMES, type CapKey, type LookInput, type MyShop, type ShopItem } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { rememberReturnPath, useAuth } from "../../auth";
import { QueryView } from "../../components";
import { plural } from "../../format";
import { Cap, CAP_NAME } from "../../games/PlayerLink";
import { useEdit } from "../../mod/useEdit";

const EARN: Partial<Record<CapKey, ReactNode>> = {
  crown: <>Finish a <Link to="/games/season">season</Link> in first place</>,
  key: <>Help beat <Link to="/games/bowser">Bowser</Link></>,
  shell: <>Finish <Link to="/games/first-steps">First Steps</Link></>,
};

export function ShopPage() {
  const { me, loading } = useAuth();
  const mine = useQuery({ queryKey: ["games", "shop", me?.id], queryFn: api.games.shop, enabled: !!me });
  return (
    <>
      <p className="muted">
        <Link to="/games">← Games</Link>
      </p>
      <h1>Coin shop</h1>
      <p className="event-intro">Spend your coins on how you look on the site. Nothing here helps you climb the list.</p>
      {loading ? null : !me ? (
        <>
          <p>
            <Link to="/login" onClick={() => rememberReturnPath("/games/shop")}>
              Log in
            </Link>{" "}
            to see your coins and buy something.
          </p>
          <Shop mine={null} name="" />
        </>
      ) : (
        <QueryView query={mine}>{(m) => <Shop mine={m} name={me.player?.displayName ?? me.displayName} />}</QueryView>
      )}
    </>
  );
}

/** `mine` is null when you're logged out: then it only shows what there is. */
function Shop({ mine, name }: { mine: MyShop | null; name: string }) {
  const { me } = useAuth();
  const wear = useEdit((look: LookInput) => api.games.wear(look));
  return (
    <>
      {mine && (
        <section className="shop-you">
          <p className="shop-name">
            <strong>{name}</strong> {mine.look.cap && <Cap cap={mine.look.cap} size={24} />}
          </p>
          {mine.look.title && <p className="player-title">{mine.look.title}</p>}
          <p className="muted">
            You have <Link to="/account?tab=coins">{plural(mine.coins, "coin")}</Link>.
            {me?.player ? (
              <>
                {" "}
                <Link to={`/players/${me.player.slug}`}>See your player page</Link>
              </>
            ) : (
              " Others see what you wear once your account is linked to a player."
            )}
          </p>
        </section>
      )}
      <section>
        <h2>Caps</h2>
        <p className="muted">A small picture beside your name, everywhere on the site.</p>
        <ul className="plain shop-list">
          {CAPS.map((cap) => {
            const item = capItem(cap);
            const has = item ? mine?.owned.includes(item) : mine?.earned.includes(cap);
            const wearing = mine?.look.cap === cap;
            return (
              <li key={cap}>
                <Cap cap={cap} size={32} />
                <span>
                  <strong>{CAP_NAME[cap]}</strong>
                  {!item && <span className="muted shop-how">{EARN[cap]}</span>}
                </span>
                {has ? (
                  <button className={wearing ? "secondary" : undefined} disabled={wear.isPending} onClick={() => wear.mutate({ cap: wearing ? null : cap })}>
                    {wearing ? "Take off" : "Wear"}
                    <span className="visually-hidden"> the {CAP_NAME[cap]}</span>
                  </button>
                ) : item ? (
                  <Buy item={item} mine={mine} name={CAP_NAME[cap]} />
                ) : (
                  <span className="muted">{mine && "Not earned yet"}</span>
                )}
              </li>
            );
          })}
        </ul>
        {wear.isError && (
          <p className="error" role="alert">
            {wear.error.message}
          </p>
        )}
      </section>
      <section>
        <h2>Title</h2>
        <p className="muted">
          A line you write yourself, shown under your name on your player page. Buy it once, then change it as often as you like.
        </p>
        {mine?.owned.includes("title") ? <TitleForm key={mine.look.title} mine={mine} /> : <Buy item="title" mine={mine} name="Title" />}
      </section>
      <section>
        <h2>Backdrop</h2>
        <p className="muted">A level picture behind the top of your player page. Buy it once, then switch between any of them.</p>
        {mine?.owned.includes("backdrop") ? <BackdropPicker mine={mine} /> : <Buy item="backdrop" mine={mine} name="Backdrop" />}
      </section>
    </>
  );
}

function Buy({ item, mine, name }: { item: ShopItem; mine: MyShop | null; name: string }) {
  const price = GAMES.shop.items[item];
  const buy = useEdit(() => api.games.buy(item));
  if (!mine) return <span>{plural(price, "coin")}</span>;
  const short = price - mine.coins;
  if (short > 0)
    return (
      <span>
        {plural(price, "coin")} <span className="muted shop-how">{short} more to go</span>
      </span>
    );
  return (
    <span>
      <button disabled={buy.isPending} onClick={() => confirm(`Buy “${name}” for ${price} coins?`) && buy.mutate(undefined)}>
        Buy for {price}
        <span className="visually-hidden"> coins: {name}</span>
      </button>
      {buy.isError && (
        <span className="error" role="alert">
          {buy.error.message}
        </span>
      )}
    </span>
  );
}

function TitleForm({ mine }: { mine: MyShop }) {
  const [title, setTitle] = useState(mine.look.title ?? "");
  const save = useEdit((t: string | null) => api.games.wear({ title: t }));
  if (mine.titleBlocked) return <p>A mod has stopped you from setting a title. Ask one of them if you think that’s wrong.</p>;
  return (
    <form
      className="stack edit-form shop-title"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(title.trim() || null);
      }}
    >
      <label>
        Your title
        <input value={title} maxLength={GAMES.shop.titleLength} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="row">
        <button disabled={save.isPending || title.trim() === (mine.look.title ?? "")}>Save</button>
        {mine.look.title && (
          <button type="button" className="secondary" disabled={save.isPending} onClick={() => save.mutate(null)}>
            Remove
          </button>
        )}
        <span className="muted">
          {title.length} of {GAMES.shop.titleLength}
        </span>
      </div>
      {save.isError && (
        <p className="error" role="alert">
          {save.error.message}
        </p>
      )}
    </form>
  );
}

function BackdropPicker({ mine }: { mine: MyShop }) {
  const pictures = useQuery({ queryKey: ["backgrounds"], queryFn: api.backgrounds, staleTime: 10 * 60_000 });
  const save = useEdit((id: number | null) => api.games.wear({ backdropImageId: id }));
  const now = mine.look.backdrop?.imageId ?? null;
  return (
    <QueryView query={pictures}>
      {(list) =>
        list.length === 0 ? (
          <p className="muted">No level has a picture yet.</p>
        ) : (
          <>
            {now !== null && (
              <p>
                <button className="secondary" disabled={save.isPending} onClick={() => save.mutate(null)}>
                  Take it down
                </button>
              </p>
            )}
            <ul className="plain backdrop-grid">
              {list.map((p) => (
                <li key={p.id}>
                  <button className="backdrop-choice" aria-pressed={p.id === now} disabled={save.isPending} onClick={() => save.mutate(p.id)}>
                    <img src={p.image.url} alt="" loading="lazy" style={{ objectPosition: `${p.image.focusX}% ${p.image.focusY}%` }} />
                    <span>{p.caption}</span>
                  </button>
                </li>
              ))}
            </ul>
            {save.isError && (
              <p className="error" role="alert">
                {save.error.message}
              </p>
            )}
          </>
        )
      }
    </QueryView>
  );
}

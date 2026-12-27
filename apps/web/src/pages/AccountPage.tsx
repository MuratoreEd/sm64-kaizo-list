import type { Me, OAuthProvider, PlayerSummary } from "@kaizo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { api, authUrls, getToken } from "../api";
import { RequireRole, useAuth } from "../auth";
import { Avatar, PlayerPicker, PROVIDER_LABEL, QueryView } from "../components";
import { useClaimSuggestions } from "../ClaimPrompt";
import { formatTier } from "../format";
import { useFeature } from "../features";
import { CoinHistory } from "../games/CoinHistory";
import { eventName } from "../games/events";
import { useEdit } from "../mod/useEdit";
import { updateSettings, useSettings } from "../settings";

const OAUTH_PROVIDERS: OAuthProvider[] = ["discord"];

const TABS = ["profile", "coins", "settings"] as const;
const TAB_LABEL = { profile: "Profile", coins: "Coins", settings: "Settings" };

export function AccountPage() {
  return (
    <RequireRole role="user">
      <Account />
    </RequireRole>
  );
}

function Account() {
  const { me, logout } = useAuth();
  const queryClient = useQueryClient();
  const location = useLocation();
  const state = location.state as { flash?: string; claim?: PlayerSummary; claimFocus?: boolean } | null;
  const flash = state?.flash;
  const setMe = (m: Me) => queryClient.setQueryData(["me", getToken()], m);

  const [name, setName] = useState(me!.displayName);
  const rename = useMutation({ mutationFn: () => api.updateMe(name), onSuccess: setMe });
  const unlink = useMutation({ mutationFn: api.unlinkIdentity, onSuccess: setMe });
  const link = useMutation({
    mutationFn: async (p: OAuthProvider) => {
      const { ticket } = await api.linkTicket();
      window.location.href = authUrls.link(p, ticket);
    },
  });

  const user = me!;
  const linked = new Set(user.identities.map((i) => i.provider));
  const [params, setParams] = useSearchParams();
  const games = useFeature("games");
  const tabs = TABS.filter((t) => t !== "coins" || games);
  const tab = tabs.find((t) => t === params.get("tab")) ?? "profile";

  return (
    <div className="narrow">
      {flash && <p className="flash">{flash}</p>}
      <h1 className="with-avatar">
        <Avatar url={user.avatarUrl} name={user.displayName} size={40} /> {user.displayName}
        {user.role !== "user" && <span className="badge">{user.role}</span>}
      </h1>

      <div className="tabs" role="tablist" aria-label="Account">
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            id={`account-tab-${t}`}
            aria-selected={tab === t}
            aria-controls="account-panel"
            className={tab === t ? "tab active" : "tab"}
            onClick={() => setParams(t === "profile" ? {} : { tab: t }, { replace: true })}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="account-panel" aria-labelledby={`account-tab-${tab}`} className="stack">
      {tab === "settings" ? (
        <SettingsPanel />
      ) : tab === "coins" ? (
        <CoinHistory />
      ) : (
      <>
      <section className="card">
        <h2>Display name</h2>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            rename.mutate();
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <button type="submit" disabled={rename.isPending || name.trim() === user.displayName}>
            Save
          </button>
        </form>
        {rename.isError && <p className="error">{rename.error.message}</p>}
      </section>

      <section className="card">
        <h2>Player</h2>
        <PlayerSection me={user} onChange={setMe} initial={state?.claim ?? null} focus={!!state?.claimFocus} />
      </section>

      <section className="card">
        <div className="row spread">
          <h2>My submissions</h2>
          <Link className="button" to="/submit">
            Submit a clear
          </Link>
        </div>
        <MySubmissions />
      </section>

      <section className="card">
        <h2>Logins</h2>
        <ul className="plain">
          <EmailLogin me={user} onChange={setMe} canUnlink={linked.size > 1} />
          {OAUTH_PROVIDERS.map((p) => {
            const identity = user.identities.find((i) => i.provider === p);
            return (
              <li key={p} className="row spread">
                <span>
                  <strong>{PROVIDER_LABEL[p]}</strong>
                  {identity ? <span className="muted"> · {identity.username}</span> : <span className="muted"> · not linked</span>}
                </span>
                {identity ? (
                  <button className="secondary" disabled={linked.size <= 1 || unlink.isPending} onClick={() => unlink.mutate(p)}>
                    Unlink
                  </button>
                ) : (
                  <button className="secondary" disabled={link.isPending} onClick={() => link.mutate(p)}>
                    Link
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {(unlink.isError || link.isError) && <p className="error">{(unlink.error ?? link.error)?.message}</p>}
      </section>

      <p>
        <button className="secondary" onClick={logout}>
          Log out
        </button>
      </p>
      </>
      )}
      </div>
    </div>
  );
}

/** The account's email login: add one, change its password or address, or remove it. */
function EmailLogin({ me, onChange, canUnlink }: { me: Me; onChange: (m: Me) => void; canUnlink: boolean }) {
  const identity = me.identities.find((i) => i.provider === "email");
  const [open, setOpen] = useState<"password" | "address" | null>(null);
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const close = () => {
    setOpen(null);
    setCurrent("");
    setPassword("");
  };
  const link = useMutation({ mutationFn: () => api.email.link(email, password), onSuccess: close });
  const change = useMutation({ mutationFn: () => api.email.changePassword(current, password), onSuccess: close });
  const unlink = useMutation({ mutationFn: () => api.unlinkIdentity("email"), onSuccess: onChange });
  const toggle = (which: "password" | "address") => {
    for (const m of [link, change, unlink]) m.reset();
    if (open === which) close();
    else {
      setOpen(which);
      setCurrent("");
      setPassword("");
    }
  };

  return (
    <li className="stack">
      <div className="row spread">
        <span>
          <strong>Email</strong>
          <span className="muted"> · {identity ? identity.username : "not linked"}</span>
        </span>
        <span className="row login-actions">
          {identity && (
            <button className="secondary" onClick={() => toggle("password")} aria-expanded={open === "password"}>
              Change password
            </button>
          )}
          <button className="secondary" onClick={() => toggle("address")} aria-expanded={open === "address"}>
            {identity ? "Change email" : "Add"}
          </button>
          {identity && (
            <button className="secondary" disabled={!canUnlink || unlink.isPending} onClick={() => unlink.mutate()}>
              Unlink
            </button>
          )}
        </span>
      </div>

      {open === "password" && (
        <form
          className="edit-form stack card"
          onSubmit={(e) => {
            e.preventDefault();
            change.mutate();
          }}
        >
          <label>
            Current password
            <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus />
          </label>
          <label>
            New password
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
            <span className="muted small-inline">At least 8 characters. Other devices get logged out.</span>
          </label>
          <div>
            <button type="submit" disabled={change.isPending}>
              Save password
            </button>
          </div>
          {change.isError && <p className="error">{change.error.message}</p>}
        </form>
      )}

      {open === "address" && (
        <form
          className="edit-form stack card"
          onSubmit={(e) => {
            e.preventDefault();
            link.mutate();
          }}
        >
          <label>
            {identity ? "New email" : "Email"}
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </label>
          <label>
            {identity ? "Password (a new one, or your current one)" : "Password"}
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
          </label>
          <div>
            <button type="submit" disabled={link.isPending}>
              Send confirmation email
            </button>
          </div>
          {link.isError && <p className="error">{link.error.message}</p>}
        </form>
      )}

      {link.isSuccess && (
        <p className="flash">
          We sent a link to <strong>{email}</strong>. Open it to {identity ? "switch to that address" : "add it as a login"}. It works for 24 hours.
        </p>
      )}
      {change.isSuccess && <p className="flash">Password changed.</p>}
      {unlink.isError && <p className="error">{unlink.error.message}</p>}
    </li>
  );
}

/** Display settings. They're kept in this browser, so they apply on this device only. */
function SettingsPanel() {
  const settings = useSettings();
  return (
    <>
      <section className="card">
        <h2>Theme</h2>
        <div className="row" role="radiogroup" aria-label="Theme">
          {(["dark", "light"] as const).map((t) => (
            <label key={t} className="check">
              <input type="radio" name="theme" checked={settings.theme === t} onChange={() => updateSettings({ theme: t })} />
              {t === "dark" ? "Dark" : "Light"}
            </label>
          ))}
        </div>
      </section>
      <section className="card">
        <h2>List</h2>
        <label className="check">
          <input type="checkbox" checked={settings.legacyColumn} onChange={(e) => updateSettings({ legacyColumn: e.target.checked })} />
          Show the legacy rating column
        </label>
        <p className="muted small-inline">
          Each star’s rating in the community Google Sheet (for example 6.35), from before tiers were split into thirds. It also shows on star pages.
        </p>
      </section>
      <p className="muted small-inline">Settings are saved in this browser.</p>
    </>
  );
}

function PlayerSection({
  me,
  onChange,
  initial,
  focus,
}: {
  me: Me;
  onChange: (m: Me) => void;
  initial: PlayerSummary | null;
  focus: boolean;
}) {
  const [picked, setPicked] = useState<PlayerSummary | null>(initial);
  const suggestions = useClaimSuggestions(me);
  const [note, setNote] = useState("");
  const claim = useMutation({ mutationFn: () => api.createClaim(picked!.id, note), onSuccess: onChange });
  const cancel = useMutation({ mutationFn: () => api.cancelClaim(me.pendingClaim!.id), onSuccess: onChange });

  if (me.player)
    return (
      <p>
        You are <Link to={`/players/${me.player.slug}`}>{me.player.displayName}</Link> on the list. Ask a mod if that’s wrong.
      </p>
    );

  if (me.pendingClaim)
    return (
      <>
        <p>
          You asked to be linked to <Link to={`/players/${me.pendingClaim.player.slug}`}>{me.pendingClaim.player.displayName}</Link>.
          A mod will review it.
        </p>
        <button className="secondary" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
          Cancel request
        </button>
      </>
    );

  return (
    <>
      <p className="muted">
        Already on the list? Claim your player so your clears are tied to this account. A mod approves each claim.
      </p>
      {picked ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            claim.mutate();
          }}
        >
          <p>
            I am <strong>{picked.displayName}</strong>{" "}
            <button type="button" className="link-button" onClick={() => setPicked(null)}>
              (change)
            </button>
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Optional: anything that helps a mod verify it (e.g. your YouTube channel)"
          />
          <div>
            <button type="submit" disabled={claim.isPending}>
              Request claim
            </button>
          </div>
          {claim.isError && <p className="error">{claim.error.message}</p>}
        </form>
      ) : (
        <>
          {!!suggestions.data?.length && (
            <div className="row claim-suggestions">
              <span className="muted">Looks like you:</span>
              {suggestions.data.map((p) => (
                <button key={p.id} type="button" className="secondary" onClick={() => setPicked(p)}>
                  {p.displayName}
                </button>
              ))}
            </div>
          )}
          <PlayerPicker onPick={setPicked} placeholder="Search for your name…" autoFocus={focus} />
        </>
      )}
    </>
  );
}

const STATUS_LABEL = { pending: "waiting for a mod", approved: "approved", rejected: "rejected" } as const;

function MySubmissions() {
  const query = useQuery({ queryKey: ["submissions", "mine"], queryFn: api.mySubmissions });
  const withdraw = useEdit(api.withdrawSubmission);
  return (
    <QueryView query={query}>
      {(subs) =>
        subs.length === 0 ? (
          <p className="muted">Nothing submitted yet.</p>
        ) : (
          <ul className="plain history">
            {subs.map((s) => (
              <li key={s.id}>
                <div className="row spread">
                  <span>
                    {s.hackClear ? (
                      <>
                        Full run of {s.hackClear.hack.name ?? s.hackClear.hack.abbreviation}
                        <span className="chip small">full hack</span>
                        <span className="muted">
                          {" "}
                          ·{" "}
                          {s.status === "approved"
                            ? `${s.hackClear.stars.filter((x) => x.approved).length} of ${s.hackClear.stars.length} stars added`
                            : `${s.hackClear.stars.length} stars`}
                        </span>
                      </>
                    ) : s.star ? (
                      <Link to={`/stars/${s.star.slug}`}>
                        {s.star.stage} – {s.star.name}
                      </Link>
                    ) : (
                      <>
                        {s.newStar?.stage} – {s.newStar?.name}
                      </>
                    )}
                    {s.newStar && <span className="chip small">new star</span>}
                    {s.event && <span className="chip small">{eventName(s.event)}</span>}
                    {!s.hackClear && <span className="muted"> · tier {formatTier(s.star?.tier ?? s.newStar?.tier ?? null)}</span>}
                  </span>
                  <span className={`status ${s.status}`}>{STATUS_LABEL[s.status]}</span>
                </div>
                <div className="muted small-inline">
                  submitted {s.createdAt.slice(0, 10)} · {s.videoUrl ? <a href={s.videoUrl}>video</a> : "no video"}
                  {s.reason && <> · reason: “{s.reason}”</>}
                  {s.status === "pending" && (
                    <>
                      {" "}
                      ·{" "}
                      <button className="link-button" disabled={withdraw.isPending} onClick={() => withdraw.mutate(s.id)}>
                        withdraw
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )
      }
    </QueryView>
  );
}

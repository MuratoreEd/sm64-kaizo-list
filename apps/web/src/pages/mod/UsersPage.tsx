import { canUse, ROLES, type Role, type UserSummary } from "@kaizo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole, useAuth } from "../../auth";
import { plural } from "../../format";
import { useEdit } from "../../mod/useEdit";
import { Avatar, PlayerPicker, identityLabel, QueryView } from "../../components";

export function UsersPage() {
  return (
    <RequireRole role="mod">
      <Users />
    </RequireRole>
  );
}

function Users() {
  const [search, setSearch] = useState("");
  const query = useQuery({ queryKey: ["users", search], queryFn: () => api.users(search) });
  return (
    <>
      <h1>Accounts</h1>
      <input className="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, login or player…" />
      <QueryView query={query}>
        {(users) =>
          users.length === 0 ? (
            <p className="muted">No accounts found.</p>
          ) : (
            <ul className="plain stack">
              {users.map((u) => (
                <UserRow key={u.id} user={u} />
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}

function UserRow({ user }: { user: UserSummary }) {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [linking, setLinking] = useState(false);
  const [coins, setCoins] = useState(false);
  const update = useMutation({
    mutationFn: (patch: { role?: Role; playerId?: number | null }) => api.updateUser(user.id, patch),
    onSuccess: () => {
      setLinking(false);
      return queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
  const isAdmin = me?.role === "admin";

  return (
    <li className="card">
      <div className="row spread">
        <span className="with-avatar">
          <Avatar url={user.avatarUrl} name={user.displayName} />
          <strong>{user.displayName}</strong>
          <span className="muted">{user.identities.map(identityLabel).join(", ")}</span>
        </span>
        {isAdmin && user.id !== me?.id ? (
          <select value={user.role} aria-label={`Role of ${user.displayName}`} onChange={(e) => update.mutate({ role: e.target.value as Role })} disabled={update.isPending}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        ) : (
          <span className="badge">{user.role}</span>
        )}
      </div>
      <div className="row">
        <span>
          Player:{" "}
          {user.player ? <Link to={`/players/${user.player.slug}`}>{user.player.displayName}</Link> : <span className="muted">none</span>}
        </span>
        {user.player ? (
          <button className="link-button" onClick={() => update.mutate({ playerId: null })} disabled={update.isPending}>
            unlink
          </button>
        ) : (
          !linking && (
            <button className="link-button" onClick={() => setLinking(true)}>
              link to player…
            </button>
          )
        )}
        {canUse(user.role, "games") && (
          <button className="link-button" aria-expanded={coins} onClick={() => setCoins((v) => !v)}>
            coins…
          </button>
        )}
      </div>
      {coins && <CoinForm userId={user.id} />}
      {linking && <PlayerPicker onPick={(p) => update.mutate({ playerId: p.id })} placeholder="Search player to link…" />}
      {update.isError && <p className="error">{update.error.message}</p>}
    </li>
  );
}

/** Gives an account coins, or takes some with a minus. The reason shows in their coin history. */
function CoinForm({ userId }: { userId: number }) {
  const [coins, setCoins] = useState("");
  const [reason, setReason] = useState("");
  const adjust = useEdit(api.mod.adjustCoins, () => {
    setCoins("");
    setReason("");
  });
  return (
    <form
      className="row inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        adjust.mutate({ userId, coins: Number(coins), reason: reason.trim() });
      }}
    >
      <input type="number" step={1} value={coins} onChange={(e) => setCoins(e.target.value)} required placeholder="50 or -50" aria-label="Coins to give, or take with a minus" />
      <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} placeholder="Reason (shown to them)" aria-label="Reason" />
      <button type="submit" disabled={adjust.isPending}>
        Save
      </button>
      {adjust.isSuccess && <span className="muted">They have {plural(adjust.data.coins, "coin")} now.</span>}
      {adjust.isError && <span className="error">{adjust.error.message}</span>}
    </form>
  );
}

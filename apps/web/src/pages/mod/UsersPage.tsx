import type { Role, UserSummary } from "@kaizo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { RequireRole, useAuth } from "../../auth";
import { Avatar, PlayerPicker, PROVIDER_LABEL, QueryView } from "../../components";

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
          <span className="muted">{user.identities.map((i) => `${PROVIDER_LABEL[i.provider]}: ${i.username}`).join(", ")}</span>
        </span>
        {isAdmin && user.id !== me?.id ? (
          <select value={user.role} onChange={(e) => update.mutate({ role: e.target.value as Role })} disabled={update.isPending}>
            <option value="user">user</option>
            <option value="mod">mod</option>
            <option value="admin">admin</option>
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
      </div>
      {linking && <PlayerPicker onPick={(p) => update.mutate({ playerId: p.id })} placeholder="Search player to link…" />}
      {update.isError && <p className="error">{update.error.message}</p>}
    </li>
  );
}

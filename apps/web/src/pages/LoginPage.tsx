import type { Role } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate } from "react-router";
import { api, authUrls } from "../api";
import { useAuth } from "../auth";
import { PROVIDER_LABEL, QueryView } from "../components";

export function LoginPage() {
  const { me } = useAuth();
  const query = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const [devName, setDevName] = useState("tester");
  const [devRole, setDevRole] = useState<Role>("user");
  if (me) return <Navigate to="/account" replace />;

  return (
    <div className="narrow">
      <h1>Log in</h1>
      <p className="muted">
        Use whichever you have. You can link the other one later. We only see your username and avatar.
      </p>
      <QueryView query={query}>
        {({ providers, devLogin }) => (
          <>
            {providers.length === 0 && !devLogin && <p className="error">Login isn’t set up on the server yet.</p>}
            <div className="stack">
              {providers.map((p) => (
                <a key={p} className={`button provider ${p}`} href={authUrls.login(p)}>
                  Continue with {PROVIDER_LABEL[p]}
                </a>
              ))}
            </div>
            {devLogin && (
              <form
                className="card dev-login"
                onSubmit={(e) => {
                  e.preventDefault();
                  location.href = authUrls.dev(devName, devRole);
                }}
              >
                <strong>Dev login</strong> <span className="muted small-inline">(local testing only)</span>
                <div className="row">
                  <input value={devName} onChange={(e) => setDevName(e.target.value)} aria-label="Name" />
                  <select value={devRole} onChange={(e) => setDevRole(e.target.value as Role)} aria-label="Role">
                    <option value="user">user</option>
                    <option value="mod">mod</option>
                    <option value="admin">admin</option>
                  </select>
                  <button type="submit">Log in</button>
                </div>
              </form>
            )}
          </>
        )}
      </QueryView>
    </div>
  );
}

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, getToken, setToken } from "../api";

/** Where the links in login emails land: #verify=<token> confirms an address, #reset=<token> sets a new password. */
export function EmailLinkPage() {
  // Read once, then drop the token from the address bar (and from history).
  const [link] = useState(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, "", location.pathname);
    const verify = params.get("verify");
    const reset = params.get("reset");
    return verify ? { kind: "verify" as const, token: verify } : reset ? { kind: "reset" as const, token: reset } : null;
  });

  if (!link)
    return (
      <div className="narrow">
        <h1>Broken link</h1>
        <p className="error">This link is missing its code. Open it straight from the email, or copy the whole address.</p>
      </div>
    );
  return link.kind === "verify" ? <Verify token={link.token} /> : <Reset token={link.token} />;
}

function Verify({ token }: { token: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const verify = useMutation({
    mutationFn: () => api.email.verify(token),
    onSuccess: (result) => {
      if (result.token) {
        setToken(result.token);
        navigate("/account", { replace: true, state: { flash: "Your email is confirmed and your account is ready." } });
      } else if (getToken()) {
        queryClient.invalidateQueries({ queryKey: ["me"] });
        navigate("/account", { replace: true, state: { flash: "Added your email login." } });
      }
    },
  });
  // The token works once, so send it once (StrictMode runs effects twice in development).
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    verify.mutate();
  }, [verify]);

  if (verify.isError)
    return (
      <div className="narrow">
        <h1>Couldn’t confirm your email</h1>
        <p className="error">{verify.error.message}</p>
        <Link to="/login">Go to log in</Link>
      </div>
    );
  if (verify.isSuccess)
    return (
      <div className="narrow">
        <h1>Email confirmed</h1>
        <p>
          You can now <Link to="/login">log in</Link> with it.
        </p>
      </div>
    );
  return <p className="muted">Confirming your email…</p>;
}

function Reset({ token }: { token: string }) {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const reset = useMutation({
    mutationFn: () => api.email.reset(token, password),
    onSuccess: ({ token: session }) => {
      setToken(session);
      navigate("/account", { replace: true, state: { flash: "Your password is changed. Any other devices were logged out." } });
    },
  });

  return (
    <div className="narrow">
      <h1>Choose a new password</h1>
      <form
        className="edit-form stack"
        onSubmit={(e) => {
          e.preventDefault();
          reset.mutate();
        }}
      >
        <label>
          New password
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
            autoFocus
          />
          <span className="muted small-inline">At least 8 characters.</span>
        </label>
        <div>
          <button type="submit" disabled={reset.isPending}>
            Save password
          </button>
        </div>
        {reset.isError && (
          <p className="error">
            {reset.error.message}{" "}
            {/expired|used/.test(reset.error.message) && <Link to="/login">Ask for a new link</Link>}
          </p>
        )}
      </form>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { setToken } from "../api";
import { takeReturnPath } from "../auth";

/** Landing spot after OAuth: reads the result from the URL fragment, then moves on. */
export function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, "", location.pathname); // drop the token from the address bar
    const token = params.get("token");
    if (token) {
      setToken(token);
      navigate(takeReturnPath(), { replace: true });
    } else if (params.get("linked")) {
      navigate("/account", { replace: true, state: { flash: `Linked your ${params.get("linked")} login.` } });
    } else {
      setError(params.get("error") ?? "Login failed.");
    }
  }, [navigate]);

  return error ? (
    <div className="narrow">
      <h1>Couldn’t log in</h1>
      <p className="error">{error}</p>
      <Link to="/login">Try again</Link>
    </div>
  ) : (
    <p className="muted">Logging you in…</p>
  );
}

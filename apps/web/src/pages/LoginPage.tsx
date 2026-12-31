import { ROLES, type Role } from "@kaizo/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { api, authUrls, setToken } from "../api";
import { takeReturnPath, useAuth } from "../auth";
import { PROVIDER_LABEL, QueryView } from "../components";
import { FirstStepsHint } from "../games/firstSteps";

type Mode = "login" | "signup" | "forgot";

export function LoginPage() {
  const { me } = useAuth();
  const query = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const [mode, setMode] = useState<Mode>("login");
  const [devName, setDevName] = useState("tester");
  const [devRole, setDevRole] = useState<Role>("user");
  if (me) return <Navigate to="/account" replace />;

  return (
    <div className="narrow">
      <h1>{mode === "signup" ? "Make an account" : mode === "forgot" ? "Reset your password" : "Log in"}</h1>
      <QueryView query={query}>
        {({ providers, email, devLogin }) => (
          <>
            {providers.length === 0 && !email && !devLogin && <p className="error">Login isn’t set up on the server yet.</p>}
            {email && <EmailForms mode={mode} setMode={setMode} />}
            {email && providers.length > 0 && <div className="or-divider">or</div>}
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
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button type="submit">Log in</button>
                </div>
              </form>
            )}
          </>
        )}
      </QueryView>
      <FirstStepsHint />
    </div>
  );
}

function EmailForms({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");

  const login = useMutation({
    mutationFn: () => api.email.login(email, password),
    onSuccess: ({ token }) => {
      setToken(token);
      navigate(takeReturnPath(), { replace: true });
    },
  });
  const signup = useMutation({ mutationFn: () => api.email.signup({ email, password, displayName }) });
  const forgot = useMutation({ mutationFn: () => api.email.forgot(email) });

  const switchTo = (m: Mode) => {
    for (const mut of [login, signup, forgot]) mut.reset();
    setMode(m);
  };

  if (mode === "signup" && signup.isSuccess)
    return (
      <div className="card">
        <h2>Check your email</h2>
        <p>
          We sent a link to <strong>{email}</strong>. Open it to finish making your account. It works for 24 hours.
        </p>
        <p className="muted small-inline">Nothing after a few minutes? Check your spam folder.</p>
      </div>
    );

  if (mode === "forgot")
    return forgot.isSuccess ? (
      <div className="card">
        <h2>Check your email</h2>
        <p>
          If an account uses <strong>{email}</strong>, we sent it a link to choose a new password. It works for 1 hour.
        </p>
        <button className="link-button" onClick={() => switchTo("login")}>
          Back to log in
        </button>
      </div>
    ) : (
      <form
        className="edit-form stack"
        onSubmit={(e) => {
          e.preventDefault();
          forgot.mutate();
        }}
      >
        <p className="muted">Enter your account’s email and we’ll send you a link to choose a new password.</p>
        <label>
          Email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <div className="row">
          <button type="submit" disabled={forgot.isPending}>
            Send reset link
          </button>
          <button type="button" className="link-button" onClick={() => switchTo("login")}>
            Back to log in
          </button>
        </div>
        {forgot.isError && <p className="error">{forgot.error.message}</p>}
      </form>
    );

  const signingUp = mode === "signup";
  const mutation = signingUp ? signup : login;
  return (
    <form
      className="edit-form stack"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      {signingUp && (
        <label>
          Display name
          <input autoComplete="nickname" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} required />
        </label>
      )}
      <label>
        Email
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label>
        Password
        <input
          type="password"
          autoComplete={signingUp ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={signingUp ? 8 : undefined}
          required
        />
        {signingUp && <span className="muted small-inline">At least 8 characters.</span>}
      </label>
      <div className="row spread">
        <button type="submit" disabled={mutation.isPending}>
          {signingUp ? "Make account" : "Log in"}
        </button>
        {!signingUp && (
          <button type="button" className="link-button" onClick={() => switchTo("forgot")}>
            Forgot your password?
          </button>
        )}
      </div>
      {mutation.isError && <p className="error">{mutation.error.message}</p>}
      <p className="muted">
        {signingUp ? "Already have an account? " : "New here? "}
        <button type="button" className="link-button" onClick={() => switchTo(signingUp ? "login" : "signup")}>
          {signingUp ? "Log in" : "Make an account"}
        </button>
      </p>
    </form>
  );
}

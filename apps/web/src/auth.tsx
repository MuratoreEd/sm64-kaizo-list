import { hasRole, type Me, type Role } from "@kaizo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { api, getToken, setToken } from "./api";

interface AuthState {
  me: Me | null;
  /** True until we know whether the stored token is valid. */
  loading: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({ me: null, loading: false, logout: async () => {} });

const RETURN_KEY = "kaizo_return_to";
/** Remember where to come back to after the OAuth round trip. */
export const rememberReturnPath = (path: string) => sessionStorage.setItem(RETURN_KEY, path);
export function takeReturnPath(): string {
  const path = sessionStorage.getItem(RETURN_KEY) ?? "/";
  sessionStorage.removeItem(RETURN_KEY);
  return path.startsWith("/") && !path.startsWith("//") ? path : "/";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState(getToken);
  const queryClient = useQueryClient();

  useEffect(() => {
    const sync = () => setTokenState(getToken());
    window.addEventListener("kaizo-auth", sync);
    window.addEventListener("storage", sync); // other tabs
    return () => {
      window.removeEventListener("kaizo-auth", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const query = useQuery({ queryKey: ["me", token], queryFn: api.me, enabled: !!token, retry: false, staleTime: 5 * 60_000 });

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setToken(null);
    queryClient.removeQueries({ queryKey: ["me"] });
  }, [queryClient]);

  const me = token ? (query.data ?? null) : null;
  return <AuthContext.Provider value={{ me, loading: !!token && query.isPending, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** True when the logged-in user can use mod tools. */
export const useIsMod = () => hasRole(useAuth().me?.role, "mod");

/** Shows children only to users with at least `role`. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="muted">Loading…</p>;
  if (!me)
    return (
      <p>
        <Link to="/login" onClick={() => rememberReturnPath(location.pathname)}>
          Log in
        </Link>{" "}
        to see this page.
      </p>
    );
  if (!hasRole(me.role, role)) return <p className="error">You don’t have access to this page.</p>;
  return <>{children}</>;
}

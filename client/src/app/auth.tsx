import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onUnauthorized } from "@/api/client";
import type { Session } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { queryClient } from "@/api/hooks";
import { clearAuthCookies, getTokenFromCookie, setAuthCookies } from "@/lib/cookieUtils";
import type { Permission, Role } from "./permissions";

import { tl } from "@/lib/i18n";
type AuthState = {
  /** undefined while the stored session is being checked. */
  session: Session | null | undefined;
  login: (username: string, password: string) => Promise<Session>;
  logout: () => void;
  can: (...permissions: Permission[]) => boolean;
  role: Role | null;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(() => (getTokenFromCookie() ? undefined : null));

  useEffect(() => {
    if (session !== undefined) return;
    api.auth.me().then(setSession).catch(() => { clearAuthCookies(); setSession(null); });
  }, [session]);

  useEffect(() => {
    const off = onUnauthorized(() => { queryClient.clear(); setSession(null); });
    return () => { off(); };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const next = await api.auth.login(username, password);
    queryClient.clear();
    setAuthCookies(next.token, next.user.role, next.user.username);
    // Signing in (or switching demo accounts) always starts at "/", which opens the new role's landing page —
    // never the page the previous account had open.
    window.history.replaceState(null, "", "/");
    setSession(next);
    return next;
  }, []);

  const logout = useCallback(() => {
    clearAuthCookies();
    queryClient.clear();
    setSession(null);
  }, []);

  const value = useMemo<AuthState>(() => {
    const granted = new Set(session?.permissions ?? []);
    return { session, login, logout, role: session?.user.role ?? null, can: (...permissions) => permissions.some((p) => granted.has(p)) };
  }, [session, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error(tl("useAuth must be used inside AuthProvider"));
  return ctx;
}

/** Signed-in session; only call below the authenticated shell. */
export function useSession() {
  const { session } = useAuth();
  if (!session) throw new Error(tl("No session"));
  return session;
}

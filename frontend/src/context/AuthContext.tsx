import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { api, getStoredUser, setToken, type UserInfo } from "../api/client";

interface AuthState {
  user: UserInfo | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<{ role: string }>;
  logout: () => void;
  isAdmin: boolean;
  canWrite: boolean; // operator or admin
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(() => getStoredUser());
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await api.me();
      setUser({ username: me.username, role: me.role, email: me.email });
    } catch {
      setUser(null);
      setToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login(username, password);
    const info: UserInfo = { username: res.username, role: res.role, email: res.email };
    setToken(res.token, info);
    setUser(info);
    return { role: res.role };
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    void api.logout().catch(() => {});
  }, []);

  const isAdmin = user?.role === "admin";
  const canWrite = isAdmin || user?.role === "operator";

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, isAdmin, canWrite }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

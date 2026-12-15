import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, TOKEN_KEY } from "./api";
import type { LoginResponse, Role, User } from "./types";

const ADMIN_ROLES: Role[] = ["Sarpanch", "Panchayat Admin", "System Admin"];

export function isAdminRole(role?: Role | null): boolean {
  return !!role && ADMIN_ROLES.includes(role);
}

interface RegisterPayload {
  username: string;
  email: string;
  password: string;
  full_name: string;
  role: "Family Head";
  phone_number?: string;
  preferred_language: string;
}

interface AuthValue {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(() => !!localStorage.getItem(TOKEN_KEY));

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setUser(null);
      return;
    }
    try {
      const me = await api.get<User>("/auth/me");
      setUser(me);
    } catch {
      logout();
    }
  }, [logout]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!localStorage.getItem(TOKEN_KEY)) {
        setLoading(false);
        return;
      }
      try {
        const me = await api.get<User>("/auth/me");
        if (active) setUser(me);
      } catch {
        if (active) logout();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [logout]);

  const login = useCallback(async (identifier: string, password: string) => {
    const response = await api.post<LoginResponse>("/auth/login", {
      username_or_email: identifier,
      password,
    });
    localStorage.setItem(TOKEN_KEY, response.access_token);
    setUser(response.user);
    return response.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const response = await api.post<LoginResponse>("/auth/register", payload, { auth: false });
    localStorage.setItem(TOKEN_KEY, response.access_token);
    setUser(response.user);
    return response.user;
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      login,
      register,
      logout,
      refreshUser,
      isAdmin: isAdminRole(user?.role),
    }),
    [user, loading, login, register, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

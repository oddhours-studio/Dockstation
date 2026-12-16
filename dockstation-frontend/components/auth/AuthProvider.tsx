"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  clearWeeklyReviews,
  getAuthMe,
  loginWithPassword,
  logoutSession,
  setupOwnerPassword,
  type AuthSessionResponse,
} from "@/lib/api";

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "expired"
  | "backend_unavailable";

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSessionResponse["session"] | null;
  signIn: (password: string) => Promise<void>;
  setupPassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  markExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<AuthSessionResponse["session"] | null>(
    null,
  );

  const refreshSession = useCallback(async () => {
    try {
      const data = await getAuthMe();
      setSession(data.session);
      setStatus("authenticated");
    } catch (err) {
      clearWeeklyReviews();
      setSession(null);
      if (err instanceof ApiError && err.code === "backend_unavailable") {
        setStatus("backend_unavailable");
      } else {
        setStatus((prev) => (prev === "authenticated" ? "expired" : "unauthenticated"));
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    getAuthMe()
      .then((data) => {
        if (!active) return;
        setSession(data.session);
        setStatus("authenticated");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSession(null);
        if (err instanceof ApiError && err.code === "backend_unavailable") {
          setStatus("backend_unavailable");
        } else {
          setStatus("unauthenticated");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (password: string) => {
    const data = await loginWithPassword(password);
    setSession(data.session);
    setStatus("authenticated");
  }, []);

  const setupPassword = useCallback(async (password: string) => {
    const data = await setupOwnerPassword(password);
    setSession(data.session);
    setStatus("authenticated");
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutSession();
    } finally {
      clearWeeklyReviews();
      setSession(null);
      setStatus("unauthenticated");
    }
  }, []);

  const markExpired = useCallback(() => {
    clearWeeklyReviews();
    setSession(null);
    setStatus("expired");
  }, []);

  return (
    <AuthContext.Provider
      value={{
        status,
        session,
        signIn,
        setupPassword,
        signOut,
        refreshSession,
        markExpired,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

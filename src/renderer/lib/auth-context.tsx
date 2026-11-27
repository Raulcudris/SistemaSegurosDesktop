import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import type { AuthUser, LoginInput, SetupInput, UpdateProfileInput } from '../../shared/types';
import logoDescar from '../assets/logo-descar.png';
import { api } from './api';

interface AuthContextValue {
  user: AuthUser | null;
  hasUsers: boolean;
  loading: boolean;
  error: string | null;
  login: (input: LoginInput) => Promise<AuthUser>;
  setup: (input: SetupInput) => Promise<AuthUser>;
  updateProfile: (input: UpdateProfileInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasUsers, setHasUsers] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const status = await api.auth.status();
      setUser(status.user);
      setHasUsers(status.hasUsers);
      setError(null);
    } catch (statusError) {
      setUser(null);
      setHasUsers(false);
      setError(statusError instanceof Error ? statusError.message : 'No se pudo verificar el acceso.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (input: LoginInput) => {
    const nextUser = await api.auth.login(input);
    setUser(nextUser);
    setHasUsers(true);
    setError(null);
    return nextUser;
  }, []);

  const setup = useCallback(async (input: SetupInput) => {
    const nextUser = await api.auth.setup(input);
    setUser(nextUser);
    setHasUsers(true);
    setError(null);
    return nextUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (input: UpdateProfileInput) => {
    const nextUser = await api.auth.updateProfile(input);
    setUser(nextUser);
    setError(null);
    return nextUser;
  }, []);

  return (
    <AuthContext.Provider value={{ user, hasUsers, loading, error, login, setup, updateProfile, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider.');
  return context;
}

export function AuthSplash() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0b1220]">
      <div className="flex flex-col items-center gap-4">
        <img
          src={logoDescar}
          alt="DESCAR"
          className="h-16 w-16 rounded-full ring-2 ring-white/10 shadow-xl shadow-black/30"
        />
        <div className="h-1 w-24 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-brand-400" />
        </div>
        <p className="text-xs text-slate-400">Cargando plataforma…</p>
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <AuthSplash />;
  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <>{children}</>;
}

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import type { AppInfo } from '../../shared/types';
import { api } from './api';

interface AppInfoContextValue {
  info: AppInfo | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

const AppInfoContext = createContext<AppInfoContextValue | null>(null);

export function AppInfoProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setInfo(await api.app.info());
    } catch {
      setInfo(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <AppInfoContext.Provider value={{ info, loading, refresh }}>{children}</AppInfoContext.Provider>;
}

export function useAppInfo(): AppInfoContextValue {
  const context = useContext(AppInfoContext);
  if (!context) throw new Error('useAppInfo debe usarse dentro de AppInfoProvider.');
  return context;
}

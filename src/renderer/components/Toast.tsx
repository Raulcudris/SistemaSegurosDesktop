import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { Icon, type IconName } from './Icon';

type ToastKind = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  detail?: string;
}

interface ToastApi {
  notify: (kind: ToastKind, message: string, detail?: string) => void;
  success: (message: string, detail?: string) => void;
  error: (message: string, detail?: string) => void;
  info: (message: string, detail?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONES: Record<ToastKind, { wrapper: string; icon: IconName; iconClass: string }> = {
  success: { wrapper: 'border-emerald-200 bg-white', icon: 'check', iconClass: 'bg-emerald-100 text-emerald-700' },
  error: { wrapper: 'border-rose-200 bg-white', icon: 'alert', iconClass: 'bg-rose-100 text-rose-700' },
  info: { wrapper: 'border-sky-200 bg-white', icon: 'info', iconClass: 'bg-sky-100 text-sky-700' },
  warning: { wrapper: 'border-amber-200 bg-white', icon: 'alert', iconClass: 'bg-amber-100 text-amber-700' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(1);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (kind: ToastKind, message: string, detail?: string) => {
      const id = counter.current++;
      setItems((current) => [...current.slice(-3), { id, kind, message, detail }]);
      window.setTimeout(() => remove(id), kind === 'error' ? 8500 : 4800);
    },
    [remove],
  );

  const value = useMemo<ToastApi>(
    () => ({
      notify,
      success: (message, detail) => notify('success', message, detail),
      error: (message, detail) => notify('error', message, detail),
      info: (message, detail) => notify('info', message, detail),
    }),
    [notify],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[70] flex w-[380px] max-w-[calc(100vw-40px)] flex-col gap-2">
        {items.map((item) => {
          const tone = TONES[item.kind];
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg shadow-slate-900/10 animate-toast-in ${tone.wrapper}`}
            >
              <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tone.iconClass}`}>
                <Icon name={tone.icon} size={15} strokeWidth={2.2} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{item.message}</p>
                {item.detail ? <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{item.detail}</p> : null}
              </div>
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Cerrar notificación"
              >
                <Icon name="close" size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast debe usarse dentro de ToastProvider.');
  return context;
}

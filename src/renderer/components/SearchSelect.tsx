import { useEffect, useRef, useState } from 'react';

import { cn } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { Icon } from './Icon';
import { Spinner } from './ui';

export interface SelectOption {
  id: number;
  label: string;
  sub?: string;
}

export function SearchSelect({
  value,
  valueLabel,
  placeholder = 'Seleccionar…',
  load,
  onChange,
  onCreate,
  createLabel,
  disabled,
  className,
}: {
  value: number | null;
  valueLabel?: string | null;
  placeholder?: string;
  load: (term: string) => Promise<SelectOption[]>;
  onChange: (id: number | null, option: SelectOption | null) => void;
  onCreate?: (term: string) => Promise<SelectOption>;
  createLabel?: (term: string) => string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [options, setOptions] = useState<SelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const debounced = useDebounced(term, 280);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (container.current && !container.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);

    load(debounced.trim())
      .then((result) => {
        if (alive) setOptions(result);
      })
      .catch(() => {
        if (alive) setOptions([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [open, debounced, load]);

  const select = (option: SelectOption) => {
    onChange(option.id, option);
    setOpen(false);
    setTerm('');
  };

  const create = async () => {
    if (!onCreate || term.trim().length < 2) return;
    setCreating(true);
    try {
      const option = await onCreate(term.trim());
      select(option);
    } catch {
      // El padre muestra el error con un toast.
    } finally {
      setCreating(false);
    }
  };

  return (
    <div ref={container} className={cn('relative', className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          'input flex items-center justify-between gap-2 text-left',
          disabled && 'cursor-not-allowed bg-slate-100 text-slate-400',
        )}
      >
        <span className={cn('truncate', value ? 'text-slate-800' : 'text-slate-400')}>
          {value ? valueLabel || 'Seleccionado' : placeholder}
        </span>
        <Icon name="chevron-down" size={15} className="shrink-0 text-slate-400" />
      </button>

      {open ? (
        <div className="absolute z-40 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 animate-fade-up">
          <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2">
            <Icon name="search" size={14} className="shrink-0 text-slate-400" />
            <input
              autoFocus
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Escribir para buscar…"
              className="h-6 w-full border-0 bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"
              maxLength={200}
            />
            {loading ? <Spinner size={13} className="shrink-0 text-brand-500" /> : null}
          </div>

          <div className="max-h-56 overflow-y-auto p-1">
            {options.length === 0 && !loading ? (
              <p className="px-3 py-4 text-center text-xs text-slate-400">Sin resultados.</p>
            ) : null}

            {options.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => select(option)}
                className={cn(
                  'flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-left transition hover:bg-brand-50',
                  value === option.id && 'bg-brand-50',
                )}
              >
                <span className="w-full truncate text-xs font-semibold text-slate-800">{option.label}</span>
                {option.sub ? <span className="w-full truncate text-[11px] text-slate-500">{option.sub}</span> : null}
              </button>
            ))}

            {onCreate && term.trim().length >= 2 ? (
              <button
                type="button"
                disabled={creating}
                onClick={() => void create()}
                className="mt-1 flex w-full items-center gap-2 rounded-lg border border-dashed border-brand-200 bg-brand-50/50 px-2.5 py-2 text-left text-xs font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-60"
              >
                {creating ? <Spinner size={13} /> : <Icon name="plus" size={14} />}
                {createLabel ? createLabel(term.trim()) : `Crear «${term.trim()}»`}
              </button>
            ) : null}
          </div>

          {value !== null ? (
            <button
              type="button"
              onClick={() => {
                onChange(null, null);
                setOpen(false);
              }}
              className="w-full border-t border-slate-100 px-3 py-2 text-left text-[11px] font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
            >
              Quitar selección
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

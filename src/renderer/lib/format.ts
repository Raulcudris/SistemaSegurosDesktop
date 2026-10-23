import type { EstadoOperacion } from '../../shared/types';

const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const decimalFormatter = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

export function money(value: number | null | undefined): string {
  return copFormatter.format(Number(value) || 0);
}

export function moneyCompact(value: number | null | undefined): string {
  const amount = Number(value) || 0;
  const absolute = Math.abs(amount);

  if (absolute >= 1_000_000_000) {
    return `$${decimalFormatter.format(amount / 1_000_000_000)} MM`;
  }
  if (absolute >= 1_000_000) {
    return `$${decimalFormatter.format(amount / 1_000_000)} M`;
  }
  if (absolute >= 1_000) {
    return `$${numberFormatter.format(amount / 1_000)} K`;
  }
  return money(amount);
}

export function number(value: number | null | undefined): string {
  return numberFormatter.format(Number(value) || 0);
}

export function percent(value: number | null | undefined): string {
  return `${decimalFormatter.format(Number(value) || 0)}%`;
}

export function dateShort(value: string | null | undefined): string {
  if (!value) return '—';
  const [date] = value.split(/[ T]/);
  const [year, month, day] = date.split('-');
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

export function dateTimeShort(value: string | null | undefined): string {
  if (!value) return '—';
  const [date, time] = value.split(/[ T]/);
  const base = dateShort(date);
  if (!time) return base;
  return `${base} ${time.slice(0, 5)}`;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  if (!year || !month) return key;
  return `${MONTHS[month - 1] ?? '?'} ${String(year).slice(2)}`;
}

export function monthLabelLong(key: string): string {
  const [year, month] = key.split('-').map(Number);
  if (!year || !month) return key;
  return `${MONTHS_LONG[month - 1] ?? '?'} ${year}`;
}

export function todayISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function nowInput(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}T${hours}:${minutes}`;
}

export function dateLong(value: string | null | undefined): string {
  if (!value) return '—';
  const [date] = value.split(/[ T]/);
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return value;
  return `${day} de ${MONTHS_LONG[month - 1]} de ${year}`;
}

export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '—';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '—';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

const ESTADO_META: Record<EstadoOperacion, { label: string; className: string; dot: string }> = {
  BORRADOR: { label: 'Borrador', className: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
  PENDIENTE: { label: 'Pendiente', className: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  EN_PROCESO: { label: 'En proceso', className: 'bg-sky-50 text-sky-700', dot: 'bg-sky-500' },
  FINALIZADO: { label: 'Finalizado', className: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  ANULADO: { label: 'Anulado', className: 'bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
};

export function estadoMeta(estado: EstadoOperacion, anulada = false) {
  if (anulada) return ESTADO_META.ANULADO;
  return ESTADO_META[estado] ?? ESTADO_META.PENDIENTE;
}

export function origenMeta(origen: string): { label: string; className: string } {
  if (origen === 'EXCEL') return { label: 'Histórico', className: 'bg-violet-50 text-violet-700' };
  return { label: 'Sistema', className: 'bg-slate-100 text-slate-600' };
}

export function downloadCsv(filename: string, rows: Array<Array<string | number>>): void {
  const content = rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell ?? '');
          return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(';'),
    )
    .join('\r\n');

  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

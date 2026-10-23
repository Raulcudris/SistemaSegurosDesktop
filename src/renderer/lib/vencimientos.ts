import type { Vencimiento, VencimientoEstado } from '../../shared/types';
import { dateLong, todayISO } from './format';

export const SERVICIOS = [
  'SOAT',
  'Tecnomecánica',
  'Impuestos vehiculares',
  'Licencia de conducción',
  'Traspaso',
  'Otro',
] as const;

const ESTADO_META: Record<
  VencimientoEstado,
  { label: string; className: string; dot: string }
> = {
  PENDIENTE: { label: 'Pendiente', className: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
  CONTACTADO: { label: 'Contactado', className: 'bg-sky-50 text-sky-700', dot: 'bg-sky-500' },
  RENOVADO: { label: 'Renovado', className: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  DESCARTADO: { label: 'Descartado', className: 'bg-slate-100 text-slate-500', dot: 'bg-slate-300' },
};

export function estadoVencimientoMeta(estado: VencimientoEstado) {
  return ESTADO_META[estado] ?? ESTADO_META.PENDIENTE;
}

export interface DueMeta {
  label: string;
  className: string;
  dot: string;
  tone: 'danger' | 'warning' | 'info' | 'neutral';
}

export function dueMeta(dias: number): DueMeta {
  if (dias < 0) {
    return {
      label: dias === -1 ? 'Vencido ayer' : `Vencido hace ${Math.abs(dias)} días`,
      className: 'bg-rose-50 text-rose-700',
      dot: 'bg-rose-500',
      tone: 'danger',
    };
  }

  if (dias === 0) {
    return {
      label: 'Vence hoy',
      className: 'bg-amber-50 text-amber-700',
      dot: 'bg-amber-500',
      tone: 'warning',
    };
  }

  if (dias === 1) {
    return {
      label: 'Vence mañana',
      className: 'bg-amber-50 text-amber-700',
      dot: 'bg-amber-500',
      tone: 'warning',
    };
  }

  if (dias <= 7) {
    return {
      label: `Vence en ${dias} días`,
      className: 'bg-amber-50 text-amber-700',
      dot: 'bg-amber-500',
      tone: 'warning',
    };
  }

  if (dias <= 30) {
    return {
      label: `Vence en ${dias} días`,
      className: 'bg-sky-50 text-sky-700',
      dot: 'bg-sky-500',
      tone: 'info',
    };
  }

  return {
    label: `Vence en ${dias} días`,
    className: 'bg-slate-100 text-slate-600',
    dot: 'bg-slate-400',
    tone: 'neutral',
  };
}

/** Suma años conservando el día, ajustando febrero 29 a fin de mes. */
export function addYears(iso: string, years: number): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return iso;

  const targetYear = year + years;
  const lastDay = new Date(targetYear, month, 0).getDate();
  const targetDay = Math.min(day, lastDay);
  return `${targetYear}-${String(month).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/** Próximo aniversario anual que quede después de hoy (para renovaciones). */
export function nextAnnualDateAfterToday(iso: string): string {
  let next = addYears(iso, 1);
  let guard = 0;

  while (next <= todayISO() && guard < 20) {
    next = addYears(next, 1);
    guard++;
  }

  return next;
}

export function normalizeWhatsAppPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;

  let digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) return `57${digits}`;
  if (digits.length === 12 && digits.startsWith('57')) return digits;

  return digits.length >= 7 ? digits : null;
}

export function buildReminderMessage(vencimiento: Vencimiento): string {
  const firstName = vencimiento.clienteNombre.trim().split(/\s+/)[0] || vencimiento.clienteNombre;
  const vehicle = vencimiento.placa ? ` del vehículo ${vencimiento.placa}` : '';
  const verb = vencimiento.diasRestantes < 0 ? 'venció' : 'vence';

  return (
    `Hola ${firstName}, le saludamos de Sistema Seguro. ` +
    `Le recordamos que el servicio de ${vencimiento.tipoServicio}${vehicle} ${verb} el ` +
    `${dateLong(vencimiento.fechaVencimiento)}. ` +
    'Podemos ayudarle a renovarlo y evitar contratiempos. ¿Desea que le agendemos la renovación?'
  );
}

export function whatsAppUrl(vencimiento: Vencimiento, message: string): string | null {
  const phone = normalizeWhatsAppPhone(vencimiento.telefono);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/** Sugiere un servicio a partir de los trámites de una operación. */
export function sugerirServicio(tramites: Array<{ nombre: string }>): string {
  const names = tramites.map((tramite) => tramite.nombre.toUpperCase());

  if (names.some((name) => name.includes('SOAT'))) return 'SOAT';
  if (names.some((name) => name.includes('TECNOMEC'))) return 'Tecnomecánica';
  if (names.some((name) => name.includes('IMPUESTO'))) return 'Impuestos vehiculares';
  if (names.some((name) => name.includes('LICENCIA'))) return 'Licencia de conducción';
  if (names.some((name) => name.includes('TRASPASO'))) return 'Traspaso';

  return tramites[0]?.nombre ?? 'Otro';
}

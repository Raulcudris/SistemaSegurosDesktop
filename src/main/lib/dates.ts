const pad = (value: number): string => String(value).padStart(2, '0');

export function isoFromParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function nowDateTime(): string {
  const now = new Date();
  return `${todayISO()} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function monthBounds(offset = 0): { desde: string; hasta: string } {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return {
    desde: `${first.getFullYear()}-${pad(first.getMonth() + 1)}-01`,
    hasta: `${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`,
  };
}

export function addMonths(iso: string, amount: number): string {
  const [year, month] = iso.slice(0, 7).split('-').map(Number);
  const date = new Date(year, month - 1 + amount, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-01`;
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  const names = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${names[month - 1] ?? '?'} ${String(year).slice(2)}`;
}

export function monthsBetween(desde: string, hasta: string): string[] {
  const result: string[] = [];
  let cursor = `${desde.slice(0, 7)}-01`;
  const end = hasta.slice(0, 7);
  let guard = 0;
  while (cursor.slice(0, 7) <= end && guard < 240) {
    result.push(cursor.slice(0, 7));
    cursor = addMonths(cursor, 1);
    guard++;
  }
  return result;
}

const validYear = (year: number): boolean => year >= 2000 && year <= new Date().getFullYear() + 2;

/**
 * Interpreta fechas de Excel: objetos Date, números de serie y textos en
 * formatos colombianos (dd/mm/aaaa) o ISO.
 */
export function parseDateValue(value: unknown): { iso: string | null; error: string | null; outOfRange: boolean } {
  if (value === null || value === undefined || String(value).trim() === '') {
    return { iso: null, error: null, outOfRange: false };
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return { iso: null, error: 'La fecha del archivo no es válida.', outOfRange: false };
    }
    const iso = isoFromParts(value.getFullYear(), value.getMonth() + 1, value.getDate());
    return { iso, error: iso ? null : 'La fecha del archivo no es válida.', outOfRange: iso ? !validYear(value.getFullYear()) : false };
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    // Serial de Excel (base 1899-12-30 por el error del año 1900).
    const millis = Math.round((value - 25569) * 86_400_000);
    const date = new Date(millis);
    const iso = isoFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    return { iso, error: iso ? null : 'La fecha del archivo no es válida.', outOfRange: iso ? !validYear(date.getUTCFullYear()) : false };
  }

  const text = String(value).trim();
  if (!text) return { iso: null, error: null, outOfRange: false };

  if (/^\d{4,6}$/.test(text)) {
    const serial = Number(text);
    if (serial > 20000 && serial < 80000) {
      return parseDateValue(serial);
    }
  }

  const patterns: Array<{ regex: RegExp; parts: (m: RegExpMatchArray) => [number, number, number] }> = [
    { regex: /^(\d{4})-(\d{1,2})-(\d{1,2})$/, parts: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
    { regex: /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, parts: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
    { regex: /^(\d{4})-(\d{2})(\d{2})$/, parts: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
    { regex: /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/, parts: (m) => [Number(m[3]), Number(m[2]), Number(m[1])] },
    { regex: /^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/, parts: (m) => [2000 + Number(m[3]), Number(m[2]), Number(m[1])] },
    { regex: /^(\d{4})(\d{2})(\d{2})$/, parts: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern.regex);
    if (!match) continue;
    const [year, month, day] = pattern.parts(match);
    const iso = isoFromParts(year, month, day);
    if (!iso) return { iso: null, error: `La fecha "${text}" no existe en el calendario.`, outOfRange: false };
    return { iso, error: null, outOfRange: !validYear(year) };
  }

  return { iso: null, error: `No se pudo interpretar la fecha "${text}".`, outOfRange: false };
}

export function isFuture(iso: string, toleranceDays = 7): boolean {
  const limit = new Date();
  limit.setDate(limit.getDate() + toleranceDays);
  return iso > `${limit.getFullYear()}-${pad(limit.getMonth() + 1)}-${pad(limit.getDate())}`;
}

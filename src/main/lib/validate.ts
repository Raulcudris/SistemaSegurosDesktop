import { AppError } from './errors';

export function cleanText(value: unknown, maxLength = 500): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

export function requiredText(value: unknown, field: string, maxLength = 500): string {
  const text = cleanText(value, maxLength);
  if (!text) throw new AppError(`${field} es obligatorio.`);
  return text;
}

export function optionalId(value: unknown, field: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new AppError(`${field} no es válido.`);
  }
  return number;
}

export function requiredId(value: unknown, field: string): number {
  const id = optionalId(value, field);
  if (id === null) throw new AppError(`${field} es obligatorio.`);
  return id;
}

export function positiveNumber(value: unknown, field: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new AppError(`${field} debe ser mayor que cero.`);
  }
  return Math.round(number * 100) / 100;
}

export function nonNegativeNumber(value: unknown, field: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new AppError(`${field} no puede ser negativo.`);
  }
  return Math.round(number * 100) / 100;
}

export function isoDate(value: unknown, field: string): string {
  const text = cleanText(value, 10);
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new AppError(`${field} debe tener el formato AAAA-MM-DD.`);
  }
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new AppError(`${field} no es una fecha válida.`);
  }
  return text;
}

export function dateTime(value: unknown, field: string): string {
  const text = cleanText(value, 19);
  if (!text) throw new AppError(`${field} es obligatoria.`);

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text} 12:00:00`;

  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(text)) {
    const normalized = text.replace('T', ' ');
    return normalized.length === 16 ? `${normalized}:00` : normalized;
  }

  throw new AppError(`${field} no tiene un formato válido.`);
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  const text = cleanText(value, 40);
  if (!text || !allowed.includes(text as T)) {
    throw new AppError(`${field} no es válido.`);
  }
  return text as T;
}

export function idList(value: unknown, field: string): number[] {
  if (!Array.isArray(value)) throw new AppError(`${field} no es una lista válida.`);
  const ids = new Set<number>();
  for (const item of value) {
    ids.add(requiredId(item, field));
  }
  return [...ids];
}

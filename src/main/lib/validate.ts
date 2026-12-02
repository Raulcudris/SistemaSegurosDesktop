import {
  MAX_DINERO,
  isTipoDocumento,
  isValidDocument,
  isValidEmail,
  isValidISODate,
  isValidDateTime,
  isValidPhone,
  isValidPlate,
  isValidVin,
  normalizeDocument,
  normalizePlate,
  normalizeVin,
  text as normalizeText,
} from '../../shared/validation';
import { AppError } from './errors';

export function cleanText(value: unknown, maxLength = 500): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

/**
 * Texto opcional que rechaza valores demasiado largos en lugar de truncarlos.
 * Se usa en formularios para avisar al usuario en vez de guardar datos cortados.
 */
export function limitedText(value: unknown, field: string, maxLength: number): string | null {
  const text = normalizeText(value);
  if (!text) return null;
  if (text.length > maxLength) {
    throw new AppError(`${field} no puede superar ${maxLength} caracteres.`);
  }
  return text;
}

export function optionalEmail(value: unknown, field = 'El correo'): string | null {
  const email = cleanText(value, 150);
  if (!email) return null;
  if (!isValidEmail(email)) {
    throw new AppError(`${field} no tiene un formato válido.`);
  }
  return email;
}

export function optionalPhone(value: unknown, field = 'El teléfono'): string | null {
  const phone = cleanText(value, 30);
  if (!phone) return null;
  if (!isValidPhone(phone)) {
    throw new AppError(`${field} debe tener entre 7 y 15 dígitos.`);
  }
  return phone;
}

export function optionalDocument(value: unknown, field = 'El documento'): string | null {
  const document = cleanText(value, 30);
  if (!document) return null;
  if (!isValidDocument(document)) {
    throw new AppError(`${field} debe tener entre 3 y 30 caracteres alfanuméricos.`);
  }
  return normalizeDocument(document);
}

export function optionalTipoDocumento(value: unknown): string | null {
  const tipo = cleanText(value, 20)?.toUpperCase() ?? null;
  if (tipo && !isTipoDocumento(tipo)) {
    throw new AppError('El tipo de documento no es válido.');
  }
  return tipo;
}

export function requiredPlate(value: unknown, field = 'La placa'): string {
  const plate = normalizePlate(value);
  if (!plate) throw new AppError(`${field} es obligatoria.`);
  if (!isValidPlate(plate)) {
    throw new AppError(`${field} debe tener entre 5 y 8 caracteres alfanuméricos.`);
  }
  return plate;
}

export function optionalVin(value: unknown): string | null {
  const vin = cleanText(value, 50);
  if (!vin) return null;
  if (!isValidVin(vin)) {
    throw new AppError('El VIN debe tener entre 6 y 17 caracteres alfanuméricos y no puede incluir I, O ni Q.');
  }
  return normalizeVin(vin);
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
  if (number > MAX_DINERO) {
    throw new AppError(`${field} no puede superar ${MAX_DINERO.toLocaleString('es-CO')}.`);
  }
  return Math.round(number * 100) / 100;
}

export function nonNegativeNumber(value: unknown, field: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new AppError(`${field} no puede ser negativo.`);
  }
  if (number > MAX_DINERO) {
    throw new AppError(`${field} no puede superar ${MAX_DINERO.toLocaleString('es-CO')}.`);
  }
  return Math.round(number * 100) / 100;
}

export function isoDate(value: unknown, field: string): string {
  const text = cleanText(value, 10);
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new AppError(`${field} debe tener el formato AAAA-MM-DD.`);
  }
  if (!isValidISODate(text)) {
    throw new AppError(`${field} no es una fecha válida.`);
  }
  return text;
}

export function dateTime(value: unknown, field: string): string {
  const text = cleanText(value, 19)?.replace('T', ' ') ?? '';
  if (!text) throw new AppError(`${field} es obligatoria.`);

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    if (!isValidISODate(text)) throw new AppError(`${field} no es una fecha válida.`);
    return `${text} 12:00:00`;
  }

  if (!isValidDateTime(text)) {
    throw new AppError(`${field} no tiene un formato válido.`);
  }

  return text.length === 16 ? `${text}:00` : text;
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

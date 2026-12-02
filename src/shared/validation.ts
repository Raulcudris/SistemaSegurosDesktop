/* Reglas de validación compartidas entre la interfaz y el proceso principal. */

export const TIPOS_DOCUMENTO = ['CC', 'NIT', 'CE', 'PASAPORTE', 'TI'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const MAX_EMAIL = 150;
export const MAX_PHONE = 30;
export const MAX_DOCUMENTO = 30;
export const MAX_PLACA = 8;
export const MAX_VIN = 17;
export const MAX_NOMBRE = 200;
export const MAX_OBSERVACIONES = 4000;
export const MAX_REFERENCIA = 120;
export const MAX_RECIBO = 80;
export const MAX_DIRECCION = 255;
export const MAX_CIUDAD = 100;
export const MAX_USUARIO = 60;
export const MAX_PASSWORD = 128;
export const MAX_DINERO = 999_999_999.99;
export const ANIO_MIN = 1950;
export const ANIO_MAX = 2100;

const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,59}$/;
const DOCUMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9./-]{2,29}$/;
const PLATE_PATTERN = /^[A-Z0-9]{5,8}$/;
const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{6,17}$/;

export function text(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function isBlank(value: unknown): boolean {
  return !text(value);
}

export function maxLength(value: unknown, max: number): boolean {
  return text(value).length <= max;
}

export function isValidName(value: unknown, min = 2, max = MAX_NOMBRE): boolean {
  const name = text(value);
  return name.length >= min && name.length <= max;
}

export function isValidEmail(value: unknown): boolean {
  const email = text(value);
  return email.length > 0 && email.length <= MAX_EMAIL && EMAIL_PATTERN.test(email);
}

export function normalizePhone(value: unknown): string {
  const raw = text(value);
  if (!raw) return '';
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

export function isValidPhone(value: unknown): boolean {
  const phone = normalizePhone(value);
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function normalizeDocument(value: unknown): string {
  return text(value).replace(/\s+/g, '').toUpperCase();
}

export function isValidDocument(value: unknown): boolean {
  const document = normalizeDocument(value);
  return document.length >= 3 && document.length <= MAX_DOCUMENTO && DOCUMENT_PATTERN.test(document);
}

export function normalizePlate(value: unknown): string {
  return text(value).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function isValidPlate(value: unknown): boolean {
  const plate = normalizePlate(value);
  return PLATE_PATTERN.test(plate) && /[A-Z]/.test(plate);
}

export function normalizeVin(value: unknown): string {
  return text(value).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function isValidVin(value: unknown): boolean {
  const vin = normalizeVin(value);
  return vin.length > 0 && VIN_PATTERN.test(vin);
}

export function isValidYear(value: unknown): boolean {
  const year = Number(value);
  return Number.isInteger(year) && year >= ANIO_MIN && year <= ANIO_MAX;
}

export function isValidISODate(value: unknown): boolean {
  const raw = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [year, month, day] = raw.split('-').map(Number);
  if (year < 1900 || year > 2200) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function isValidDateTime(value: unknown): boolean {
  const raw = text(value).replace('T', ' ');
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})[ ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return false;
  if (!isValidISODate(match[1])) return false;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  const seconds = match[4] === undefined ? 0 : Number(match[4]);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59 && seconds >= 0 && seconds <= 59;
}

export function isValidUsername(value: unknown): boolean {
  return USERNAME_PATTERN.test(text(value).toLowerCase());
}

export function passwordIssues(value: unknown): string[] {
  const password = String(value ?? '');
  const issues: string[] = [];
  if (password.length < 8) issues.push('al menos 8 caracteres');
  if (password.length > MAX_PASSWORD) issues.push(`máximo ${MAX_PASSWORD} caracteres`);
  if (!/[A-Za-z]/.test(password)) issues.push('una letra');
  if (!/\d/.test(password)) issues.push('un número');
  return issues;
}

export function isValidPassword(value: unknown): boolean {
  return passwordIssues(value).length === 0;
}

export function isValidMoney(value: unknown): boolean {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number <= MAX_DINERO;
}

export function isValidNonNegativeMoney(value: unknown): boolean {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= MAX_DINERO;
}

export function isValidIntegerInRange(value: unknown, min: number, max: number): boolean {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max;
}

export function isTipoDocumento(value: unknown): value is TipoDocumento {
  return TIPOS_DOCUMENTO.includes(text(value).toUpperCase() as TipoDocumento);
}

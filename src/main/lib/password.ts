import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

import { AppError } from './errors';

const ALGORITHM = 'scrypt';
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

/** Valida la política mínima de contraseñas nuevas. Devuelve la contraseña original. */
export function assertPasswordStrength(password: string): string {
  if (password.length < 8 || password.length > 128) {
    throw new AppError('La contraseña debe tener entre 8 y 128 caracteres.');
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new AppError('La contraseña debe incluir al menos una letra y un número.');
  }
  return password;
}

function deriveKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

/** Genera un hash con sal única. Formato: scrypt$sal$hash */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derived = await deriveKey(password, salt);
  return `${ALGORITHM}$${salt}$${derived.toString('hex')}`;
}

/** Compara una contraseña con el hash almacenado sin filtrar tiempos. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, salt, hash] = String(stored ?? '').split('$');
  if (algorithm !== ALGORITHM || !salt || !hash) return false;

  try {
    const expected = Buffer.from(hash, 'hex');
    if (expected.length !== KEY_LENGTH) return false;
    const derived = await deriveKey(password, salt);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

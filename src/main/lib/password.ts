import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const ALGORITHM = 'scrypt';
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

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

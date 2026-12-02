import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import type {
  AuthStatus,
  AuthUser,
  ChangePasswordInput,
  LoginInput,
  SetupInput,
  UpdateProfileInput,
  UsuarioRol,
} from '../../shared/types';
import { getPool } from '../db/connection';
import { AppError, assert } from '../lib/errors';
import { assertPasswordStrength, hashPassword, verifyPassword } from '../lib/password';

interface UsuarioRow extends RowDataPacket {
  id: number;
  nombre: string;
  usuario: string;
  password_hash: string;
  rol: string;
  activo: number;
  ultimo_acceso: string | null;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_TIME_MS = 60_000;
const failedAttempts = new Map<string, { count: number; until: number }>();

let currentUser: AuthUser | null = null;

function mapUser(row: UsuarioRow): AuthUser {
  const rol: UsuarioRol = row.rol === 'ADMIN' ? 'ADMIN' : 'OPERADOR';
  return {
    id: Number(row.id),
    nombre: row.nombre,
    usuario: row.usuario,
    rol,
    activo: Boolean(row.activo),
    ultimoAcceso: row.ultimo_acceso,
  };
}

function cleanName(value: unknown): string {
  const nombre = String(value ?? '').trim();
  assert(
    nombre.length >= 2 && nombre.length <= 200,
    'El nombre debe tener entre 2 y 200 caracteres.',
  );
  return nombre;
}

function cleanUsernameForSetup(value: unknown): string {
  const usuario = String(value ?? '').trim().toLowerCase();
  assert(
    /^[a-z0-9][a-z0-9._-]{2,59}$/.test(usuario),
    'El usuario debe tener entre 3 y 60 caracteres y solo puede incluir letras sin tildes, números, punto, guion o guion bajo.',
  );
  return usuario;
}

function cleanPassword(value: unknown): string {
  const password = String(value ?? '');
  assertPasswordStrength(password);
  return password;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function failLogin(key: string): Promise<never> {
  const now = Date.now();
  const previous = failedAttempts.get(key);
  const count = (previous?.count ?? 0) + 1;

  if (count >= MAX_FAILED_ATTEMPTS) {
    failedAttempts.set(key, { count: 0, until: now + LOCK_TIME_MS });
    await delay(250);
    throw new AppError('Demasiados intentos fallidos. Espera un minuto e inténtalo de nuevo.');
  }

  failedAttempts.set(key, { count, until: 0 });
  await delay(250);
  throw new AppError('Usuario o contraseña incorrectos.');
}

export function getCurrentUser(): AuthUser | null {
  return currentUser;
}

export function requireAuth(): AuthUser {
  if (!currentUser) {
    throw new AppError('Debes iniciar sesión para continuar.', 'AUTH_REQUIRED');
  }
  return currentUser;
}

export function requireAdmin(): AuthUser {
  const user = requireAuth();
  if (user.rol !== 'ADMIN') {
    throw new AppError('Solo un administrador puede realizar esta acción.', 'FORBIDDEN');
  }
  return user;
}

/** Mantiene sincronizada la sesión activa cuando el propio usuario edita su cuenta. */
export function syncCurrentUser(
  changes: Partial<Pick<AuthUser, 'nombre' | 'usuario' | 'rol' | 'activo'>>,
): void {
  if (!currentUser) return;
  currentUser = { ...currentUser, ...changes };
}

export async function getAuthStatus(): Promise<AuthStatus> {
  const [rows] = await getPool().query<RowDataPacket[]>('SELECT COUNT(*) AS total FROM usuarios');
  return {
    hasUsers: Number(rows[0]?.total ?? 0) > 0,
    user: currentUser,
  };
}

export async function setup(input: SetupInput): Promise<AuthUser> {
  const nombre = cleanName(input?.nombre);
  const usuario = cleanUsernameForSetup(input?.usuario);
  const password = cleanPassword(input?.password);
  const pool = getPool();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM usuarios LIMIT 1 FOR UPDATE',
    );
    assert(
      existing.length === 0,
      'Ya existe una cuenta de acceso. Inicia sesión con tus credenciales.',
    );

    const passwordHash = await hashPassword(password);
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO usuarios (nombre, usuario, password_hash, rol, activo, ultimo_acceso)
       VALUES (?, ?, ?, 'ADMIN', 1, NOW())`,
      [nombre, usuario, passwordHash],
    );

    await connection.commit();

    const [created] = await pool.query<UsuarioRow[]>('SELECT * FROM usuarios WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);
    assert(created[0], 'No se pudo recuperar la cuenta creada.');

    currentUser = mapUser(created[0]);
    return currentUser;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError('Ese usuario ya existe. Elige otro nombre de usuario.');
    }
    throw error;
  } finally {
    connection.release();
  }
}

export async function login(input: LoginInput): Promise<AuthUser> {
  const usuario = String(input?.usuario ?? '').trim().toLowerCase();
  const password = String(input?.password ?? '');
  assert(usuario.length > 0 && password.length > 0, 'Escribe tu usuario y contraseña.');

  const key = usuario;
  const now = Date.now();
  const attempt = failedAttempts.get(key);

  if (attempt && attempt.until > now) {
    const seconds = Math.max(1, Math.ceil((attempt.until - now) / 1000));
    throw new AppError(`Demasiados intentos fallidos. Espera ${seconds} segundos.`);
  }

  const [rows] = await getPool().query<UsuarioRow[]>(
    'SELECT * FROM usuarios WHERE usuario = ? LIMIT 1',
    [usuario],
  );
  const row = rows[0];
  const passwordOk = row ? await verifyPassword(password, row.password_hash) : false;

  if (!row || !passwordOk) {
    return failLogin(key);
  }

  assert(Boolean(row.activo), 'Tu cuenta está inactiva. Contacta al administrador.');

  failedAttempts.delete(key);
  const pool = getPool();
  await pool.execute('UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = ?', [row.id]);

  const [updated] = await pool.query<UsuarioRow[]>('SELECT * FROM usuarios WHERE id = ? LIMIT 1', [
    row.id,
  ]);
  currentUser = mapUser(updated[0] ?? row);
  return currentUser;
}

export function logout(): void {
  currentUser = null;
}

export async function changePassword(input: ChangePasswordInput): Promise<void> {
  const user = requireAuth();
  const actual = String(input?.actual ?? '');
  const nueva = cleanPassword(input?.nueva);
  assert(actual.length > 0, 'Escribe tu contraseña actual.');
  assert(actual !== nueva, 'La nueva contraseña debe ser diferente a la actual.');

  const [rows] = await getPool().query<UsuarioRow[]>(
    'SELECT * FROM usuarios WHERE id = ? LIMIT 1',
    [user.id],
  );
  const row = rows[0];
  assert(row, 'No se encontró la cuenta de acceso.');

  const passwordOk = await verifyPassword(actual, row.password_hash);
  assert(passwordOk, 'La contraseña actual no es correcta.');

  const passwordHash = await hashPassword(nueva);
  await getPool().execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [passwordHash, user.id]);
}

/** Permite que el usuario autenticado cambie su nombre visible y su usuario de acceso. */
export async function updateProfile(input: UpdateProfileInput): Promise<AuthUser> {
  const user = requireAuth();
  const nombre = cleanName(input?.nombre);
  const usuario = cleanUsernameForSetup(input?.usuario);
  const pool = getPool();

  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM usuarios WHERE usuario = ? AND id <> ? LIMIT 1',
    [usuario, user.id],
  );
  assert(existing.length === 0, 'Ese nombre de usuario ya está en uso. Elige otro.');

  try {
    await pool.execute('UPDATE usuarios SET nombre = ?, usuario = ? WHERE id = ?', [
      nombre,
      usuario,
      user.id,
    ]);
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError('Ese nombre de usuario ya está en uso. Elige otro.');
    }
    throw error;
  }

  currentUser = { ...user, nombre, usuario };
  return currentUser;
}

/** Invalida la sesión si la cuenta dejó de existir o fue desactivada. */
export async function validateCurrentSession(): Promise<void> {
  if (!currentUser) return;

  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT id FROM usuarios WHERE id = ? AND activo = 1 LIMIT 1',
    [currentUser.id],
  );
  if (rows.length === 0) currentUser = null;
}

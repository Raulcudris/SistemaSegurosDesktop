import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import type {
  CreateUserInput,
  Paged,
  ResetUserPasswordInput,
  UpdateUserInput,
  UserListParams,
  UsuarioListItem,
  UsuarioRol,
} from '../../shared/types';
import { getPool } from '../db/connection';
import { AppError, assert } from '../lib/errors';
import { assertPasswordStrength, hashPassword } from '../lib/password';
import { cleanText, oneOf, requiredId, requiredText } from '../lib/validate';
import { requireAdmin, syncCurrentUser } from './auth';

interface UsuarioRow extends RowDataPacket {
  id: number;
  nombre: string;
  usuario: string;
  rol: string;
  activo: number;
  ultimo_acceso: string | null;
  created_at: string;
}

const USER_SELECT = `
  SELECT id, nombre, usuario, rol, activo, ultimo_acceso, created_at
    FROM usuarios
`;

function mapUser(row: UsuarioRow): UsuarioListItem {
  return {
    id: Number(row.id),
    nombre: row.nombre,
    usuario: row.usuario,
    rol: row.rol === 'ADMIN' ? 'ADMIN' : 'OPERADOR',
    activo: Boolean(row.activo),
    ultimoAcceso: row.ultimo_acceso,
    createdAt: row.created_at,
  };
}

function cleanNombre(value: unknown): string {
  const nombre = requiredText(value, 'El nombre', 150);
  assert(nombre.length >= 2, 'El nombre debe tener al menos 2 caracteres.');
  return nombre;
}

function cleanUsuario(value: unknown): string {
  const usuario = String(value ?? '').trim().toLowerCase();
  assert(
    /^[a-z0-9][a-z0-9._-]{2,59}$/.test(usuario),
    'El usuario debe tener entre 3 y 60 caracteres y solo puede incluir letras sin tildes, números, punto, guion o guion bajo.',
  );
  return usuario;
}

function cleanRol(value: unknown): UsuarioRol {
  return oneOf(value, ['ADMIN', 'OPERADOR'] as const, 'El rol');
}

function isDuplicate(error: unknown): boolean {
  return (error as { code?: string }).code === 'ER_DUP_ENTRY';
}

async function getUserRow(id: number): Promise<UsuarioRow> {
  const [rows] = await getPool().query<UsuarioRow[]>(`${USER_SELECT} WHERE id = ? LIMIT 1`, [
    requiredId(id, 'El usuario'),
  ]);
  if (!rows[0]) throw new AppError('El usuario no existe.');
  return rows[0];
}

async function otherActiveAdmins(targetId: number): Promise<number> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM usuarios
      WHERE rol = 'ADMIN' AND activo = 1 AND id <> ?`,
    [targetId],
  );
  return Number(rows[0]?.total ?? 0);
}

export async function listUsers(params: UserListParams = {}): Promise<Paged<UsuarioListItem>> {
  requireAdmin();

  const pool = getPool();
  const page = Math.max(1, Math.trunc(Number(params.page) || 1));
  const pageSize = Math.min(100, Math.max(5, Math.trunc(Number(params.pageSize) || 20)));
  const search = cleanText(params.search, 100);

  const conditions: string[] = [];
  const values: unknown[] = [];

  if (search) {
    conditions.push('(nombre LIKE ? OR usuario LIKE ?)');
    const like = `%${search}%`;
    values.push(like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM usuarios ${where}`,
    values,
  );
  const total = Number(countRows[0]?.total ?? 0);
  const offset = (page - 1) * pageSize;

  const [rows] = await pool.query<UsuarioRow[]>(
    `${USER_SELECT} ${where}
      ORDER BY activo DESC, rol ASC, nombre ASC
      LIMIT ${pageSize} OFFSET ${offset}`,
    values,
  );

  return { items: rows.map(mapUser), total, page, pageSize };
}

export async function createUser(input: CreateUserInput): Promise<UsuarioListItem> {
  requireAdmin();

  const nombre = cleanNombre(input?.nombre);
  const usuario = cleanUsuario(input?.usuario);
  const rol = cleanRol(input?.rol);
  const activo = Boolean(input?.activo);
  const password = assertPasswordStrength(String(input?.password ?? ''));
  const passwordHash = await hashPassword(password);

  try {
    const [result] = await getPool().execute<ResultSetHeader>(
      `INSERT INTO usuarios (nombre, usuario, password_hash, rol, activo)
       VALUES (?, ?, ?, ?, ?)`,
      [nombre, usuario, passwordHash, rol, activo ? 1 : 0],
    );

    return mapUser(await getUserRow(Number(result.insertId)));
  } catch (error) {
    if (isDuplicate(error)) {
      throw new AppError('Ese nombre de usuario ya está en uso. Elige otro.');
    }
    throw error;
  }
}

export async function updateUser(id: number, input: UpdateUserInput): Promise<UsuarioListItem> {
  const admin = requireAdmin();
  const current = await getUserRow(id);
  const nombre = cleanNombre(input?.nombre);
  const usuario = cleanUsuario(input?.usuario);
  const rol = cleanRol(input?.rol);
  const activo = Boolean(input?.activo);

  if (current.id === admin.id) {
    assert(rol === 'ADMIN', 'No puedes quitarte el rol de administrador a ti mismo.');
    assert(activo, 'No puedes desactivar tu propia cuenta.');
  }

  const wasActiveAdmin = current.rol === 'ADMIN' && Boolean(current.activo);
  if (wasActiveAdmin && (rol !== 'ADMIN' || !activo)) {
    assert(
      (await otherActiveAdmins(current.id)) > 0,
      'Debe quedar al menos un administrador activo en el sistema.',
    );
  }

  try {
    await getPool().execute(
      `UPDATE usuarios
          SET nombre = ?, usuario = ?, rol = ?, activo = ?
        WHERE id = ?`,
      [nombre, usuario, rol, activo ? 1 : 0, current.id],
    );
  } catch (error) {
    if (isDuplicate(error)) {
      throw new AppError('Ese nombre de usuario ya está en uso. Elige otro.');
    }
    throw error;
  }

  if (current.id === admin.id) {
    syncCurrentUser({ nombre, usuario, rol, activo });
  }

  return mapUser(await getUserRow(current.id));
}

export async function resetUserPassword(
  id: number,
  input: ResetUserPasswordInput,
): Promise<void> {
  requireAdmin();
  const user = await getUserRow(id);
  const password = assertPasswordStrength(String(input?.nueva ?? ''));
  const passwordHash = await hashPassword(password);

  await getPool().execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [
    passwordHash,
    user.id,
  ]);
}

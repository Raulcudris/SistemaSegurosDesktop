import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { AppError } from '../lib/errors';
import {
  cleanText,
  limitedText,
  optionalDocument,
  optionalEmail,
  optionalPhone,
  optionalTipoDocumento,
  requiredId,
  requiredText,
} from '../lib/validate';
import type { Cliente, ClientInput, Paged } from '../../shared/types';

const CLIENT_SELECT = `
  SELECT
    c.id,
    c.nombre,
    c.documento,
    c.tipo_documento,
    c.correo,
    c.direccion,
    c.ciudad,
    c.observaciones,
    c.activo,
    DATE_FORMAT(c.created_at, '%Y-%m-%d') AS created_at,
    (SELECT t.numero FROM cliente_telefonos t
      WHERE t.cliente_id = c.id
      ORDER BY t.principal DESC, t.id ASC LIMIT 1) AS telefono,
    (SELECT COUNT(*) FROM operaciones o WHERE o.cliente_id = c.id) AS operaciones
  FROM clientes c
`;

function mapClient(row: RowDataPacket): Cliente {
  return {
    id: Number(row.id),
    nombre: String(row.nombre),
    documento: row.documento ?? null,
    tipoDocumento: row.tipo_documento ?? null,
    correo: row.correo ?? null,
    telefono: row.telefono ?? null,
    direccion: row.direccion ?? null,
    ciudad: row.ciudad ?? null,
    observaciones: row.observaciones ?? null,
    activo: Boolean(row.activo),
    operaciones: Number(row.operaciones ?? 0),
    createdAt: String(row.created_at),
  };
}

function normalizeInput(input: ClientInput) {
  const nombre = requiredText(input.nombre, 'El nombre del cliente', 200);
  if (nombre.length < 2) {
    throw new AppError('El nombre del cliente debe tener al menos 2 caracteres.');
  }

  return {
    nombre,
    documento: optionalDocument(input.documento, 'El documento del cliente'),
    tipoDocumento: optionalTipoDocumento(input.tipoDocumento),
    correo: optionalEmail(input.correo, 'El correo del cliente'),
    telefono: optionalPhone(input.telefono, 'El teléfono del cliente'),
    direccion: limitedText(input.direccion, 'La dirección', 255),
    ciudad: limitedText(input.ciudad, 'La ciudad', 100),
    observaciones: limitedText(input.observaciones, 'Las observaciones', 4000),
  };
}

async function replacePhone(clientId: number, telefono: string | null): Promise<void> {
  const pool = getPool();
  await pool.query('UPDATE cliente_telefonos SET principal = 0 WHERE cliente_id = ?', [clientId]);
  if (!telefono) return;

  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM cliente_telefonos WHERE cliente_id = ? AND numero = ? LIMIT 1',
    [clientId, telefono],
  );

  if (rows[0]) {
    await pool.query('UPDATE cliente_telefonos SET principal = 1 WHERE id = ?', [rows[0].id]);
  } else {
    await pool.query(
      'INSERT INTO cliente_telefonos (cliente_id, numero, tipo, principal) VALUES (?, ?, ?, 1)',
      [clientId, telefono, 'Celular'],
    );
  }
}

export async function listClients(params: {
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<Cliente>> {
  const pool = getPool();
  const page = Math.max(1, Math.trunc(Number(params.page) || 1));
  const pageSize = Math.min(200, Math.max(5, Math.trunc(Number(params.pageSize) || 20)));

  const conditions: string[] = [];
  const values: unknown[] = [];
  const search = cleanText(params.search, 100);

  if (search) {
    conditions.push(`(
      c.nombre LIKE ? OR c.documento LIKE ? OR c.correo LIKE ? OR
      EXISTS (SELECT 1 FROM cliente_telefonos t WHERE t.cliente_id = c.id AND t.numero LIKE ?)
    )`);
    const like = `%${search}%`;
    values.push(like, like, like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [countRows] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM clientes c ${where}`, values);
  const total = Number(countRows[0]?.total ?? 0);
  const offset = (page - 1) * pageSize;

  const [rows] = await pool.query<RowDataPacket[]>(
    `${CLIENT_SELECT} ${where} ORDER BY c.nombre ASC LIMIT ${pageSize} OFFSET ${offset}`,
    values,
  );

  return { items: rows.map(mapClient), total, page, pageSize };
}

export async function getClient(id: number): Promise<Cliente> {
  const [rows] = await getPool().query<RowDataPacket[]>(`${CLIENT_SELECT} WHERE c.id = ? LIMIT 1`, [requiredId(id, 'El cliente')]);
  if (!rows[0]) throw new AppError('El cliente no existe.');
  return mapClient(rows[0]);
}

export async function createClient(input: ClientInput): Promise<Cliente> {
  const data = normalizeInput(input);
  const pool = getPool();

  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO clientes (nombre, documento, tipo_documento, correo, direccion, ciudad, observaciones)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [data.nombre, data.documento, data.tipoDocumento, data.correo, data.direccion, data.ciudad, data.observaciones],
  );

  const id = Number(result.insertId);
  await replacePhone(id, data.telefono);
  return getClient(id);
}

export async function updateClient(id: number, input: ClientInput): Promise<void> {
  const clientId = requiredId(id, 'El cliente');
  const data = normalizeInput(input);

  await getPool().query(
    `UPDATE clientes
        SET nombre = ?, documento = ?, tipo_documento = ?, correo = ?,
            direccion = ?, ciudad = ?, observaciones = ?
      WHERE id = ?`,
    [data.nombre, data.documento, data.tipoDocumento, data.correo, data.direccion, data.ciudad, data.observaciones, clientId],
  );

  await replacePhone(clientId, data.telefono);
}

import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import type { Catalogos, CatalogoItem, EstadoOperacion } from '../../shared/types';
import { ESTADOS } from './operations';
import { requiredText } from '../lib/validate';

function mapCatalog(rows: RowDataPacket[]): CatalogoItem[] {
  return rows.map((row) => ({
    id: Number(row.id),
    nombre: String(row.nombre),
    activo: Boolean(row.activo),
  }));
}

export async function getCatalogs(): Promise<Catalogos> {
  const pool = getPool();

  const [tramites] = await pool.query<RowDataPacket[]>(
    'SELECT id, nombre, activo FROM tipos_tramite ORDER BY nombre',
  );
  const [medios] = await pool.query<RowDataPacket[]>(
    'SELECT id, nombre, activo FROM medios_pago WHERE activo = 1 ORDER BY id',
  );
  const [cobros] = await pool.query<RowDataPacket[]>(
    'SELECT id, nombre, activo FROM conceptos_cobro WHERE activo = 1 ORDER BY id',
  );
  const [egresos] = await pool.query<RowDataPacket[]>(
    'SELECT id, nombre, activo FROM conceptos_egreso WHERE activo = 1 ORDER BY id',
  );
  const [organismos] = await pool.query<RowDataPacket[]>(
    'SELECT id, nombre, activo FROM organismos_transito WHERE activo = 1 ORDER BY nombre',
  );

  return {
    tiposTramite: mapCatalog(tramites),
    mediosPago: mapCatalog(medios),
    conceptosCobro: mapCatalog(cobros),
    conceptosEgreso: mapCatalog(egresos),
    organismos: mapCatalog(organismos),
    estados: ESTADOS as EstadoOperacion[],
  };
}

export async function ensureOrganism(nombre: string): Promise<CatalogoItem> {
  const name = requiredText(nombre, 'El organismo de tránsito', 150);
  const pool = getPool();

  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id, nombre, activo FROM organismos_transito WHERE UPPER(nombre) = UPPER(?) LIMIT 1',
    [name],
  );

  if (rows[0]) {
    return { id: Number(rows[0].id), nombre: String(rows[0].nombre), activo: Boolean(rows[0].activo) };
  }

  const [result] = await pool.execute<ResultSetHeader>(
    'INSERT INTO organismos_transito (nombre, ciudad) VALUES (?, ?)',
    [name, name],
  );

  return { id: Number(result.insertId), nombre: name, activo: true };
}

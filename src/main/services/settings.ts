import type { RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';

/** Lee un valor de la tabla `configuracion`. Devuelve null si no existe. */
export async function getSetting(clave: string): Promise<string | null> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT valor FROM configuracion WHERE clave = ? LIMIT 1',
    [clave],
  );
  return rows[0]?.valor ?? null;
}

/** Guarda o actualiza un valor de configuración interna. */
export async function setSetting(clave: string, valor: string, descripcion: string | null = null): Promise<void> {
  await getPool().query(
    `INSERT INTO configuracion (clave, valor, descripcion)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE valor = VALUES(valor), descripcion = VALUES(descripcion)`,
    [clave, valor, descripcion],
  );
}

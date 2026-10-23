import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { AppError } from '../lib/errors';
import type { DuplicateGroup, MaintenanceStatus } from '../../shared/types';

const DUPLICATE_FILTER = `
  s.origen = 'SISTEMA'
  AND s.id > 2
  AND NOT EXISTS (SELECT 1 FROM operacion_cobros x WHERE x.operacion_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM egresos x WHERE x.operacion_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM pagos x WHERE x.operacion_id = s.id)
  AND EXISTS (
    SELECT 1 FROM operaciones e
     WHERE e.origen = 'EXCEL' AND e.fecha = s.fecha AND e.vehiculo_id = s.vehiculo_id
  )
`;

const DUPLICATE_SELECT = `
  SELECT
    s.id AS sistema_id,
    s.numero AS sistema_numero,
    DATE_FORMAT(s.fecha, '%Y-%m-%d') AS fecha,
    v.placa,
    c.nombre AS cliente,
    (SELECT e.id FROM operaciones e
      WHERE e.origen = 'EXCEL' AND e.fecha = s.fecha AND e.vehiculo_id = s.vehiculo_id
      LIMIT 1) AS excel_id,
    (SELECT e.numero FROM operaciones e
      WHERE e.origen = 'EXCEL' AND e.fecha = s.fecha AND e.vehiculo_id = s.vehiculo_id
      LIMIT 1) AS excel_numero
  FROM operaciones s
  LEFT JOIN vehiculos v ON v.id = s.vehiculo_id
  LEFT JOIN clientes c ON c.id = s.cliente_id
  WHERE ${DUPLICATE_FILTER}
`;

export async function getMaintenanceStatus(): Promise<MaintenanceStatus> {
  const pool = getPool();

  const [counts] = await pool.query<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN origen = 'SISTEMA' THEN 1 ELSE 0 END) AS sistema,
       SUM(CASE WHEN origen = 'EXCEL' THEN 1 ELSE 0 END) AS excel,
       SUM(CASE WHEN origen = 'SISTEMA' AND id <= 2 THEN 1 ELSE 0 END) AS prueba
     FROM operaciones`,
  );

  const [duplicateCount] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM operaciones s WHERE ${DUPLICATE_FILTER}`,
  );

  const [duplicateRows] = await pool.query<RowDataPacket[]>(`${DUPLICATE_SELECT} ORDER BY s.fecha DESC, s.id DESC LIMIT 100`);

  const [history] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total, COALESCE(SUM(c.total), 0) AS monto
       FROM operaciones o
       JOIN (SELECT operacion_id, SUM(valor) AS total FROM operacion_cobros GROUP BY operacion_id) c
         ON c.operacion_id = o.id
      WHERE o.origen = 'EXCEL' AND o.cobro_conciliado = 0 AND o.anulada = 0`,
  );

  const [totals] = await pool.query<RowDataPacket[]>(
    `SELECT
       (SELECT COALESCE(SUM(valor), 0) FROM operacion_cobros) AS cobros,
       (SELECT COALESCE(SUM(valor), 0) FROM egresos WHERE anulado = 0) AS egresos,
       (SELECT COALESCE(SUM(valor), 0) FROM pagos WHERE anulado = 0) AS pagos`,
  );

  const duplicados: DuplicateGroup[] = duplicateRows.map((row) => ({
    sistemaId: Number(row.sistema_id),
    sistemaNumero: String(row.sistema_numero),
    excelId: Number(row.excel_id),
    excelNumero: String(row.excel_numero),
    fecha: String(row.fecha),
    placa: row.placa ?? null,
    cliente: row.cliente ?? null,
  }));

  return {
    totalOperaciones: Number(counts[0]?.total ?? 0),
    operacionesSistema: Number(counts[0]?.sistema ?? 0),
    operacionesExcel: Number(counts[0]?.excel ?? 0),
    operacionesPrueba: Number(counts[0]?.prueba ?? 0),
    duplicadosTotal: Number(duplicateCount[0]?.total ?? 0),
    duplicados,
    historicosSinConciliar: Number(history[0]?.total ?? 0),
    montoSinConciliar: Number(history[0]?.monto ?? 0),
    totalCobros: Number(totals[0]?.cobros ?? 0),
    totalEgresos: Number(totals[0]?.egresos ?? 0),
    totalPagos: Number(totals[0]?.pagos ?? 0),
  };
}

async function idsToDelete(connection: PoolConnection): Promise<number[]> {
  const [rows] = await connection.query<RowDataPacket[]>(
    `SELECT s.id FROM operaciones s WHERE ${DUPLICATE_FILTER}`,
  );
  return rows.map((row) => Number(row.id));
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

export async function cleanupDuplicates(confirm: string): Promise<{ deleted: number }> {
  if (confirm !== 'ELIMINAR') {
    throw new AppError('Debes escribir ELIMINAR para confirmar la limpieza.');
  }

  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();
    const ids = await idsToDelete(connection);

    if (ids.length === 0) {
      await connection.commit();
      return { deleted: 0 };
    }

    for (const group of chunks(ids, 500)) {
      const placeholders = group.map(() => '?').join(',');
      // Las operaciones duplicadas no tienen dinero por definición, pero se
      // limpian las tablas hijas para que el borrado nunca falle por una FK.
      await connection.query(`DELETE FROM pagos WHERE operacion_id IN (${placeholders})`, group);
      await connection.query(`DELETE FROM operacion_cobros WHERE operacion_id IN (${placeholders})`, group);
      await connection.query(`DELETE FROM egresos WHERE operacion_id IN (${placeholders})`, group);
      await connection.query(`DELETE FROM operacion_tramites WHERE operacion_id IN (${placeholders})`, group);
      await connection.query(`DELETE FROM operacion_compradores WHERE operacion_id IN (${placeholders})`, group);
      await connection.query(`DELETE FROM operaciones WHERE id IN (${placeholders})`, group);
    }

    await connection.commit();
    return { deleted: ids.length };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function markHistoricalSettled(confirm: string): Promise<{ updated: number }> {
  if (confirm !== 'CONCILIAR') {
    throw new AppError('Debes escribir CONCILIAR para confirmar la acción.');
  }

  const [result] = await getPool().execute<ResultSetHeader>(
    `UPDATE operaciones
        SET cobro_conciliado = 1
      WHERE origen = 'EXCEL'
        AND cobro_conciliado = 0
        AND anulada = 0
        AND EXISTS (SELECT 1 FROM operacion_cobros c WHERE c.operacion_id = operaciones.id)`,
  );

  return { updated: result.affectedRows ?? 0 };
}

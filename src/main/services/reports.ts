import type { RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { monthsBetween, monthBounds, todayISO } from '../lib/dates';
import { isoDate } from '../lib/validate';
import type {
  ClientTotal,
  ConceptTotal,
  MonthPoint,
  ReportParams,
  ReportSummary,
} from '../../shared/types';

/** En el histórico los egresos se empezaron a registrar en mayo de 2023. */
const EXPENSES_START = '2023-05-01';

function normalizeRange(params: ReportParams): { desde: string; hasta: string } {
  const current = monthBounds(0);
  const desde = params.desde ? isoDate(params.desde, 'La fecha inicial') : current.desde;
  const hasta = params.hasta ? isoDate(params.hasta, 'La fecha final') : todayISO();
  if (desde > hasta) throw new Error('La fecha inicial no puede ser mayor que la final.');
  return { desde, hasta };
}

export async function getSummary(params: ReportParams): Promise<ReportSummary> {
  const { desde, hasta } = normalizeRange(params);

  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(*) FROM operaciones
         WHERE fecha BETWEEN ? AND ? AND estado <> 'ANULADO' AND anulada = 0) AS operaciones,
       (SELECT COALESCE(SUM(oc.valor), 0)
          FROM operacion_cobros oc
          JOIN operaciones o ON o.id = oc.operacion_id
         WHERE o.fecha BETWEEN ? AND ? AND o.estado <> 'ANULADO' AND o.anulada = 0) AS ingresos,
       (SELECT COALESCE(SUM(e.valor), 0)
          FROM egresos e
         WHERE DATE(e.fecha) BETWEEN ? AND ? AND e.anulado = 0) AS egresos,
       (SELECT COALESCE(SUM(p.valor), 0)
          FROM pagos p
         WHERE DATE(p.fecha) BETWEEN ? AND ? AND p.anulado = 0) AS recaudado`,
    [desde, hasta, desde, hasta, desde, hasta, desde, hasta],
  );

  const row = rows[0] ?? {};
  const operaciones = Number(row.operaciones ?? 0);
  const ingresos = Number(row.ingresos ?? 0);
  const egresos = Number(row.egresos ?? 0);
  const recaudado = Number(row.recaudado ?? 0);
  const utilidad = Math.round((ingresos - egresos) * 100) / 100;

  return {
    desde,
    hasta,
    operaciones,
    ingresos,
    egresos,
    utilidad,
    recaudado,
    ticketPromedio: operaciones > 0 ? Math.round((ingresos / operaciones) * 100) / 100 : 0,
    margen: ingresos > 0 ? Math.round((utilidad / ingresos) * 10000) / 100 : 0,
    egresosIncompletos: desde < EXPENSES_START,
  };
}

export async function getMonthlySeries(params: ReportParams): Promise<MonthPoint[]> {
  const { desde, hasta } = normalizeRange(params);
  const pool = getPool();

  const [incomeRows] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(o.fecha, '%Y-%m') AS mes, COALESCE(SUM(oc.valor), 0) AS total
       FROM operacion_cobros oc
       JOIN operaciones o ON o.id = oc.operacion_id
      WHERE o.fecha BETWEEN ? AND ? AND o.estado <> 'ANULADO' AND o.anulada = 0
      GROUP BY mes`,
    [desde, hasta],
  );

  const [expenseRows] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(e.fecha, '%Y-%m') AS mes, COALESCE(SUM(e.valor), 0) AS total
       FROM egresos e
      WHERE DATE(e.fecha) BETWEEN ? AND ? AND e.anulado = 0
      GROUP BY mes`,
    [desde, hasta],
  );

  const income = new Map<string, number>();
  for (const row of incomeRows) income.set(String(row.mes), Number(row.total));

  const expenses = new Map<string, number>();
  for (const row of expenseRows) expenses.set(String(row.mes), Number(row.total));

  return monthsBetween(desde, hasta).map((mes) => {
    const ingresos = income.get(mes) ?? 0;
    const egresos = expenses.get(mes) ?? 0;
    return {
      mes,
      ingresos: Math.round(ingresos * 100) / 100,
      egresos: Math.round(egresos * 100) / 100,
      utilidad: Math.round((ingresos - egresos) * 100) / 100,
    };
  });
}

export async function getByConcept(
  params: ReportParams & { tipo: 'COBRO' | 'EGRESO' },
): Promise<ConceptTotal[]> {
  const { desde, hasta } = normalizeRange(params);
  const pool = getPool();

  if (params.tipo === 'EGRESO') {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ce.nombre, COALESCE(SUM(e.valor), 0) AS valor,
              COUNT(DISTINCT e.operacion_id) AS operaciones
         FROM egresos e
         JOIN conceptos_egreso ce ON ce.id = e.concepto_egreso_id
        WHERE DATE(e.fecha) BETWEEN ? AND ? AND e.anulado = 0
        GROUP BY ce.id, ce.nombre
        ORDER BY valor DESC`,
      [desde, hasta],
    );

    return rows.map((row) => ({
      nombre: String(row.nombre),
      valor: Number(row.valor),
      operaciones: Number(row.operaciones),
    }));
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT cc.nombre, COALESCE(SUM(oc.valor), 0) AS valor,
            COUNT(DISTINCT oc.operacion_id) AS operaciones
       FROM operacion_cobros oc
       JOIN conceptos_cobro cc ON cc.id = oc.concepto_cobro_id
       JOIN operaciones o ON o.id = oc.operacion_id
      WHERE o.fecha BETWEEN ? AND ? AND o.estado <> 'ANULADO' AND o.anulada = 0
      GROUP BY cc.id, cc.nombre
      ORDER BY valor DESC`,
    [desde, hasta],
  );

  return rows.map((row) => ({
    nombre: String(row.nombre),
    valor: Number(row.valor),
    operaciones: Number(row.operaciones),
  }));
}

export async function getByClient(params: ReportParams): Promise<ClientTotal[]> {
  const { desde, hasta } = normalizeRange(params);

  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT
       COALESCE(c.nombre, '(sin cliente)') AS cliente,
       COUNT(*) AS operaciones,
       COALESCE(SUM(COALESCE(cob.total, 0)), 0) AS ingresos,
       COALESCE(SUM(GREATEST(COALESCE(cob.total, 0) - COALESCE(pag.total, 0), 0)), 0) AS saldo
     FROM operaciones o
     LEFT JOIN clientes c ON c.id = o.cliente_id
     LEFT JOIN (
       SELECT operacion_id, SUM(valor) AS total FROM operacion_cobros GROUP BY operacion_id
     ) cob ON cob.operacion_id = o.id
     LEFT JOIN (
       SELECT operacion_id, SUM(valor) AS total FROM pagos WHERE anulado = 0 GROUP BY operacion_id
     ) pag ON pag.operacion_id = o.id
     WHERE o.fecha BETWEEN ? AND ? AND o.estado <> 'ANULADO' AND o.anulada = 0
     GROUP BY c.id, c.nombre
     ORDER BY ingresos DESC
     LIMIT 20`,
    [desde, hasta],
  );

  return rows.map((row) => ({
    cliente: String(row.cliente),
    operaciones: Number(row.operaciones),
    ingresos: Number(row.ingresos),
    saldo: Number(row.saldo),
  }));
}

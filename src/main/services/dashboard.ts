import type { RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { addMonths, monthBounds, todayISO } from '../lib/dates';
import type { AlertasResumen, DashboardAlert, DashboardData, DashboardKpi } from '../../shared/types';
import { getDashboardVencimientos } from './alerts';
import { getMonthlySeries, getByConcept } from './reports';
import { listOperations } from './operations';
import { recentPayments } from './payments';

async function periodKpi(desde: string, hasta: string): Promise<DashboardKpi> {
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
  const ingresos = Number(row.ingresos ?? 0);
  const egresos = Number(row.egresos ?? 0);

  return {
    operaciones: Number(row.operaciones ?? 0),
    ingresos,
    egresos,
    utilidad: Math.round((ingresos - egresos) * 100) / 100,
    recaudado: Number(row.recaudado ?? 0),
  };
}

async function getReceivables(): Promise<{ pendiente: number; operaciones: number; conciliado: number }> {
  const [result] = await getPool().query<RowDataPacket[]>(
    `SELECT COUNT(*) AS operaciones, COALESCE(SUM(d.saldo), 0) AS pendiente
       FROM (
         SELECT o.id, GREATEST(COALESCE(c.total, 0) - COALESCE(p.total, 0), 0) AS saldo
           FROM operaciones o
           LEFT JOIN (SELECT operacion_id, SUM(valor) AS total FROM operacion_cobros GROUP BY operacion_id) c
             ON c.operacion_id = o.id
           LEFT JOIN (SELECT operacion_id, SUM(valor) AS total FROM pagos WHERE anulado = 0 GROUP BY operacion_id) p
             ON p.operacion_id = o.id
          WHERE o.estado <> 'ANULADO' AND o.anulada = 0 AND o.cobro_conciliado = 0
       ) d
      WHERE d.saldo > 0`,
  );

  const [conciliated] = await getPool().query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM operaciones WHERE cobro_conciliado = 1 AND anulada = 0`,
  );

  return {
    pendiente: Number(result[0]?.pendiente ?? 0),
    operaciones: Number(result[0]?.operaciones ?? 0),
    conciliado: Number(conciliated[0]?.total ?? 0),
  };
}

async function getAlerts(vencimientos: AlertasResumen): Promise<DashboardAlert[]> {
  const pool = getPool();
  const alerts: DashboardAlert[] = [];

  if (vencimientos.vencidos > 0) {
    alerts.push({
      tipo: 'DANGER',
      titulo: `${vencimientos.vencidos.toLocaleString('es-CO')} ${
        vencimientos.vencidos === 1 ? 'servicio vencido' : 'servicios vencidos'
      }`,
      detalle:
        'Hay clientes con servicios vencidos. Revisa las alertas y envíales un recordatorio para ofrecer la renovación.',
      accion: 'ALERTAS',
    });
  } else if (vencimientos.criticos > 0) {
    alerts.push({
      tipo: 'WARNING',
      titulo: `${vencimientos.criticos.toLocaleString('es-CO')} ${
        vencimientos.criticos === 1 ? 'servicio vence' : 'servicios vencen'
      } esta semana`,
      detalle: 'Es un buen momento para contactar a los clientes y ofrecerles la renovación.',
      accion: 'ALERTAS',
    });
  } else if (vencimientos.activos > 0) {
    alerts.push({
      tipo: 'INFO',
      titulo: `${vencimientos.activos.toLocaleString('es-CO')} ${
        vencimientos.activos === 1 ? 'servicio programado' : 'servicios programados'
      }`,
      detalle: 'Revisa la agenda de vencimientos y contacta a los clientes antes de que venzan.',
      accion: 'ALERTAS',
    });
  }

  const [duplicateRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM operaciones s
      WHERE s.origen = 'SISTEMA' AND s.id > 2
        AND NOT EXISTS (SELECT 1 FROM operacion_cobros x WHERE x.operacion_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM egresos x WHERE x.operacion_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM pagos x WHERE x.operacion_id = s.id)
        AND EXISTS (
          SELECT 1 FROM operaciones e
           WHERE e.origen = 'EXCEL' AND e.fecha = s.fecha AND e.vehiculo_id = s.vehiculo_id
        )`,
  );

  const duplicates = Number(duplicateRows[0]?.total ?? 0);
  if (duplicates > 0) {
    alerts.push({
      tipo: 'DANGER',
      titulo: `${duplicates.toLocaleString('es-CO')} operaciones duplicadas detectadas`,
      detalle:
        'La historia fue importada dos veces. Los conteos y reportes están inflados. Puedes limpiarlas de forma segura desde Mantenimiento.',
      accion: 'MANTENIMIENTO',
    });
  }

  const [historyRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total, COALESCE(SUM(c.total), 0) AS monto
       FROM operaciones o
       JOIN (SELECT operacion_id, SUM(valor) AS total FROM operacion_cobros GROUP BY operacion_id) c
         ON c.operacion_id = o.id
      WHERE o.origen = 'EXCEL' AND o.cobro_conciliado = 0 AND o.anulada = 0`,
  );

  const pendingHistory = Number(historyRows[0]?.total ?? 0);
  const amount = Number(historyRows[0]?.monto ?? 0);
  if (pendingHistory > 0) {
    alerts.push({
      tipo: 'WARNING',
      titulo: `${pendingHistory.toLocaleString('es-CO')} operaciones históricas sin conciliar`,
      detalle: `Aparecen como cartera pendiente por $${amount.toLocaleString('es-CO')}, pero son operaciones ya cobradas antes del sistema.`,
      accion: 'MANTENIMIENTO',
    });
  }

  const [futureRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total, COALESCE(SUM(c.total), 0) AS monto
       FROM operaciones o
       LEFT JOIN (SELECT operacion_id, SUM(valor) AS total FROM operacion_cobros GROUP BY operacion_id) c
         ON c.operacion_id = o.id
      WHERE o.fecha > ? AND o.estado <> 'ANULADO' AND o.anulada = 0`,
    [todayISO()],
  );

  const future = Number(futureRows[0]?.total ?? 0);
  if (future > 0) {
    const futureAmount = Number(futureRows[0]?.monto ?? 0);
    alerts.push({
      tipo: 'WARNING',
      titulo: `${future.toLocaleString('es-CO')} operaciones con fecha futura`,
      detalle: `Suman $${futureAmount.toLocaleString('es-CO')} en ingresos y no se incluyen en los indicadores del mes. Revisa si son errores de digitación.`,
    });
  }

  return alerts;
}

export async function getDashboard(): Promise<DashboardData> {
  const current = monthBounds(0);
  const previous = monthBounds(-1);
  const today = todayISO();
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const seriesStart = addMonths(`${current.desde.slice(0, 7)}-01`, -11);

  const vencimientos = await getDashboardVencimientos();

  const [kpiMes, kpiMesAnterior, kpiHistorico, cartera, serie, conceptos, ultimasOperaciones, ultimosPagos, alertas] =
    await Promise.all([
      // El mes en curso se muestra hasta hoy: las fechas futuras suelen ser
      // errores de digitación y no deben inflar los indicadores.
      periodKpi(current.desde, today < current.hasta ? today : current.hasta),
      periodKpi(previous.desde, previous.hasta),
      periodKpi('1900-01-01', today),
      getReceivables(),
      getMonthlySeries({ desde: seriesStart, hasta: today }),
      getByConcept({ desde: yearStart, hasta: today, tipo: 'COBRO' }),
      listOperations({ page: 1, pageSize: 8 }),
      recentPayments(6),
      getAlerts(vencimientos.resumen),
    ]);

  return {
    kpiMes,
    kpiMesAnterior,
    kpiHistorico,
    cartera,
    serie,
    topConceptos: conceptos.slice(0, 8),
    ultimasOperaciones: ultimasOperaciones.items,
    ultimosPagos,
    vencimientos,
    alertas,
  };
}

import type { RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { cleanText, dateTime, isoDate, limitedText, positiveNumber, requiredId } from '../lib/validate';
import type { Pago, PaymentInput, PaymentListParams, PaymentPaged } from '../../shared/types';

const PAYMENT_JOINS = `
  FROM pagos p
  JOIN operaciones o ON o.id = p.operacion_id
  LEFT JOIN clientes c ON c.id = o.cliente_id
  LEFT JOIN vehiculos v ON v.id = o.vehiculo_id
  JOIN medios_pago mp ON mp.id = p.medio_pago_id
`;

const PAYMENT_SELECT = `
  SELECT
    p.id,
    p.operacion_id,
    o.numero AS operacion_numero,
    c.nombre AS cliente_nombre,
    v.placa,
    DATE_FORMAT(p.fecha, '%Y-%m-%d %H:%i') AS fecha,
    p.medio_pago_id,
    mp.nombre AS medio,
    p.valor,
    p.referencia,
    p.observacion,
    p.anulado,
    p.motivo_anulacion,
    DATE_FORMAT(p.fecha_anulacion, '%Y-%m-%d %H:%i') AS fecha_anulacion
  ${PAYMENT_JOINS}
`;

function mapPayment(row: RowDataPacket): Pago {
  return {
    id: Number(row.id),
    operacionId: Number(row.operacion_id),
    operacionNumero: String(row.operacion_numero),
    clienteNombre: row.cliente_nombre ?? null,
    placa: row.placa ?? null,
    fecha: String(row.fecha),
    medioPagoId: Number(row.medio_pago_id),
    medioPago: String(row.medio),
    valor: Number(row.valor),
    referencia: row.referencia ?? null,
    observacion: row.observacion ?? null,
    anulado: Boolean(row.anulado),
    fechaAnulacion: row.fecha_anulacion ? String(row.fecha_anulacion) : null,
    motivoAnulacion: row.motivo_anulacion ?? null,
  };
}

export async function listPayments(operacionId: number): Promise<Pago[]> {
  const id = requiredId(operacionId, 'La operación');
  const [rows] = await getPool().query<RowDataPacket[]>(
    `${PAYMENT_SELECT} WHERE p.operacion_id = ? ORDER BY p.fecha DESC, p.id DESC`,
    [id],
  );
  return rows.map(mapPayment);
}

export async function listPaymentHistory(params: PaymentListParams): Promise<PaymentPaged> {
  const pool = getPool();
  const page = Math.max(1, Math.trunc(Number(params.page) || 1));
  const pageSize = Math.min(100, Math.max(5, Math.trunc(Number(params.pageSize) || 20)));
  const search = cleanText(params.search, 100);
  const desde = params.desde ? isoDate(params.desde, 'La fecha inicial') : null;
  const hasta = params.hasta ? isoDate(params.hasta, 'La fecha final') : null;

  const conditions: string[] = [];
  const values: unknown[] = [];

  if (search) {
    conditions.push(
      '(o.numero LIKE ? OR c.nombre LIKE ? OR v.placa LIKE ? OR p.referencia LIKE ? OR p.observacion LIKE ? OR mp.nombre LIKE ?)',
    );
    const like = `%${search}%`;
    values.push(like, like, like, like, like, like);
  }

  if (desde) {
    conditions.push('p.fecha >= ?');
    values.push(`${desde} 00:00:00`);
  }

  if (hasta) {
    conditions.push('p.fecha <= ?');
    values.push(`${hasta} 23:59:59`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total ${PAYMENT_JOINS} ${where}`,
    values,
  );

  const [summaryRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       COALESCE(SUM(CASE WHEN p.anulado = 0 THEN p.valor ELSE 0 END), 0) AS total_valor,
       COALESCE(SUM(CASE WHEN p.anulado = 1 THEN 1 ELSE 0 END), 0) AS total_anulados
     ${PAYMENT_JOINS} ${where}`,
    values,
  );

  const offset = (page - 1) * pageSize;
  const [rows] = await pool.query<RowDataPacket[]>(
    `${PAYMENT_SELECT} ${where} ORDER BY p.fecha DESC, p.id DESC LIMIT ${pageSize} OFFSET ${offset}`,
    values,
  );

  return {
    items: rows.map(mapPayment),
    total: Number(countRows[0]?.total ?? 0),
    page,
    pageSize,
    totalValor: Number(summaryRows[0]?.total_valor ?? 0),
    totalAnulados: Number(summaryRows[0]?.total_anulados ?? 0),
  };
}

export async function recentPayments(limit = 8): Promise<Pago[]> {
  const safeLimit = Math.min(50, Math.max(1, Math.trunc(limit)));
  const [rows] = await getPool().query<RowDataPacket[]>(
    `${PAYMENT_SELECT} WHERE p.anulado = 0 ORDER BY p.fecha DESC, p.id DESC LIMIT ${safeLimit}`,
  );
  return rows.map(mapPayment);
}

export async function createPayment(input: PaymentInput): Promise<Pago[]> {
  const operacionId = requiredId(input.operacionId, 'La operación');
  const medioPagoId = requiredId(input.medioPagoId, 'El medio de pago');
  const fecha = dateTime(input.fecha, 'La fecha del pago');
  const valor = positiveNumber(input.valor, 'El valor del pago');
  const referencia = limitedText(input.referencia, 'La referencia', 120);
  const observacion = limitedText(input.observacion, 'La observación', 2000);

  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();

    const [operationRows] = await connection.query<RowDataPacket[]>(
      `SELECT id, numero, estado, anulada, cobro_conciliado
         FROM operaciones WHERE id = ? FOR UPDATE`,
      [operacionId],
    );
    const operation = operationRows[0];
    if (!operation) throw new Error('La operación no existe.');
    if (operation.anulada || operation.estado === 'ANULADO') {
      throw new Error('No se pueden registrar pagos en una operación anulada.');
    }

    const [medioRows] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM medios_pago WHERE id = ? AND activo = 1 LIMIT 1',
      [medioPagoId],
    );
    if (!medioRows[0]) throw new Error('El medio de pago seleccionado no existe.');

    const [totalRows] = await connection.query<RowDataPacket[]>(
      `SELECT
         (SELECT COALESCE(SUM(valor), 0) FROM operacion_cobros WHERE operacion_id = ?) AS cobros,
         (SELECT COALESCE(SUM(valor), 0) FROM pagos WHERE operacion_id = ? AND anulado = 0) AS pagos`,
      [operacionId, operacionId],
    );

    const cobros = Number(totalRows[0]?.cobros ?? 0);
    const pagos = Number(totalRows[0]?.pagos ?? 0);
    const saldo = Math.round((cobros - pagos) * 100) / 100;

    if (cobros <= 0) {
      throw new Error('La operación no tiene cobros registrados. Primero guarda la liquidación.');
    }
    if (saldo <= 0) {
      throw new Error('La operación no tiene saldo pendiente.');
    }
    if (valor > saldo) {
      throw new Error(
        `El pago (${valor.toLocaleString('es-CO')}) supera el saldo pendiente (${saldo.toLocaleString('es-CO')}).`,
      );
    }

    await connection.query(
      `INSERT INTO pagos (operacion_id, medio_pago_id, fecha, valor, referencia, observacion)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [operacionId, medioPagoId, fecha, valor, referencia, observacion],
    );

    if (operation.cobro_conciliado) {
      await connection.query('UPDATE operaciones SET cobro_conciliado = 0 WHERE id = ?', [operacionId]);
    }

    await connection.commit();
    return listPayments(operacionId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function cancelPayment(id: number, motivo: string): Promise<void> {
  const paymentId = requiredId(id, 'El pago');
  const reason = cleanText(motivo, 500);
  if (!reason || reason.length < 3) throw new Error('Escribe el motivo de la anulación.');

  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT id, operacion_id, anulado FROM pagos WHERE id = ? FOR UPDATE',
      [paymentId],
    );
    const payment = rows[0];
    if (!payment) throw new Error('El pago no existe.');
    if (payment.anulado) throw new Error('El pago ya fue anulado.');

    await connection.query(
      `UPDATE pagos SET anulado = 1, fecha_anulacion = NOW(), motivo_anulacion = ?
        WHERE id = ?`,
      [reason, paymentId],
    );

    await connection.query(
      'UPDATE operaciones SET cobro_conciliado = 0 WHERE id = ? AND cobro_conciliado = 1',
      [payment.operacion_id],
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

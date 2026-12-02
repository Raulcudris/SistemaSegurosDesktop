import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { cleanText, dateTime, limitedText, positiveNumber, requiredId } from '../lib/validate';
import type { Paged, Pago, PaymentInput } from '../../shared/types';

const PAYMENT_SELECT = `
  SELECT
    p.id,
    p.operacion_id,
    o.numero AS operacion_numero,
    c.nombre AS cliente_nombre,
    DATE_FORMAT(p.fecha, '%Y-%m-%d %H:%i') AS fecha,
    p.medio_pago_id,
    mp.nombre AS medio,
    p.valor,
    p.referencia,
    p.observacion,
    p.anulado
  FROM pagos p
  JOIN operaciones o ON o.id = p.operacion_id
  LEFT JOIN clientes c ON c.id = o.cliente_id
  JOIN medios_pago mp ON mp.id = p.medio_pago_id
`;

function mapPayment(row: RowDataPacket): Pago {
  return {
    id: Number(row.id),
    operacionId: Number(row.operacion_id),
    operacionNumero: String(row.operacion_numero),
    clienteNombre: row.cliente_nombre ?? null,
    fecha: String(row.fecha),
    medioPagoId: Number(row.medio_pago_id),
    medioPago: String(row.medio),
    valor: Number(row.valor),
    referencia: row.referencia ?? null,
    observacion: row.observacion ?? null,
    anulado: Boolean(row.anulado),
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

  const [result] = await getPool().execute<ResultSetHeader>(
    `UPDATE pagos SET anulado = 1, fecha_anulacion = NOW(), motivo_anulacion = ?
      WHERE id = ? AND anulado = 0`,
    [reason, paymentId],
  );

  if (!result.affectedRows) throw new Error('El pago no existe o ya fue anulado.');
}

export type { Paged };

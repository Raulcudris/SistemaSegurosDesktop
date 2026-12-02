import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { AppError } from '../lib/errors';
import { cleanText, dateTime, limitedText, optionalId, positiveNumber, requiredId } from '../lib/validate';
import type { Egreso, ExpenseInput, ExpenseListParams, ExpensePaged } from '../../shared/types';

const EXPENSE_SELECT = `
  SELECT
    e.id,
    e.operacion_id,
    o.numero AS operacion_numero,
    c.nombre AS cliente_nombre,
    v.placa,
    e.concepto_egreso_id,
    ce.nombre AS concepto,
    DATE_FORMAT(e.fecha, '%Y-%m-%d %H:%i') AS fecha,
    e.valor,
    e.beneficiario,
    e.referencia,
    e.observacion,
    e.anulado
  FROM egresos e
  JOIN conceptos_egreso ce ON ce.id = e.concepto_egreso_id
  LEFT JOIN operaciones o ON o.id = e.operacion_id
  LEFT JOIN clientes c ON c.id = o.cliente_id
  LEFT JOIN vehiculos v ON v.id = o.vehiculo_id
`;

function mapExpense(row: RowDataPacket): Egreso {
  return {
    id: Number(row.id),
    operacionId: row.operacion_id === null ? null : Number(row.operacion_id),
    operacionNumero: row.operacion_numero ?? null,
    clienteNombre: row.cliente_nombre ?? null,
    placa: row.placa ?? null,
    conceptoId: Number(row.concepto_egreso_id),
    concepto: String(row.concepto),
    fecha: String(row.fecha),
    valor: Number(row.valor),
    beneficiario: row.beneficiario ?? null,
    referencia: row.referencia ?? null,
    observacion: row.observacion ?? null,
    anulado: Boolean(row.anulado),
  };
}

export async function listExpenses(params: ExpenseListParams): Promise<ExpensePaged> {
  const pool = getPool();
  const page = Math.max(1, Math.trunc(Number(params.page) || 1));
  const pageSize = Math.min(200, Math.max(5, Math.trunc(Number(params.pageSize) || 20)));

  const conditions: string[] = [];
  const values: unknown[] = [];

  const search = cleanText(params.search, 100);
  if (search) {
    conditions.push(`(
      ce.nombre LIKE ? OR e.beneficiario LIKE ? OR e.referencia LIKE ? OR
      o.numero LIKE ? OR c.nombre LIKE ? OR v.placa LIKE ?
    )`);
    const like = `%${search}%`;
    values.push(like, like, like, like, like, like);
  }

  if (params.conceptoId) {
    conditions.push('e.concepto_egreso_id = ?');
    values.push(Number(params.conceptoId));
  }
  if (params.desde) {
    conditions.push('DATE(e.fecha) >= ?');
    values.push(params.desde);
  }
  if (params.hasta) {
    conditions.push('DATE(e.fecha) <= ?');
    values.push(params.hasta);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [aggregateRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN e.anulado = 0 THEN e.valor ELSE 0 END), 0) AS total_valor
       FROM egresos e
       JOIN conceptos_egreso ce ON ce.id = e.concepto_egreso_id
       LEFT JOIN operaciones o ON o.id = e.operacion_id
       LEFT JOIN clientes c ON c.id = o.cliente_id
       LEFT JOIN vehiculos v ON v.id = o.vehiculo_id
       ${where}`,
    values,
  );

  const total = Number(aggregateRows[0]?.total ?? 0);
  const totalValor = Number(aggregateRows[0]?.total_valor ?? 0);
  const offset = (page - 1) * pageSize;

  const [rows] = await pool.query<RowDataPacket[]>(
    `${EXPENSE_SELECT} ${where} ORDER BY e.fecha DESC, e.id DESC LIMIT ${pageSize} OFFSET ${offset}`,
    values,
  );

  return { items: rows.map(mapExpense), total, page, pageSize, totalValor };
}

export async function createExpense(input: ExpenseInput): Promise<void> {
  const operacionId = optionalId(input.operacionId, 'La operación');
  const conceptoId = requiredId(input.conceptoId, 'El concepto');
  const fecha = dateTime(input.fecha, 'La fecha del egreso');
  const valor = positiveNumber(input.valor, 'El valor del egreso');
  const beneficiario = limitedText(input.beneficiario, 'El beneficiario', 200);
  const referencia = limitedText(input.referencia, 'La referencia', 120);
  const observacion = limitedText(input.observacion, 'La observación', 2000);

  const pool = getPool();
  const [conceptRows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM conceptos_egreso WHERE id = ? AND activo = 1 LIMIT 1',
    [conceptoId],
  );
  if (!conceptRows[0]) throw new AppError('El concepto de egreso no existe.');

  if (operacionId) {
    const [operationRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM operaciones WHERE id = ? LIMIT 1',
      [operacionId],
    );
    if (!operationRows[0]) throw new AppError('La operación asociada no existe.');
  }

  await pool.execute<ResultSetHeader>(
    `INSERT INTO egresos (operacion_id, concepto_egreso_id, fecha, valor, beneficiario, referencia, observacion)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [operacionId, conceptoId, fecha, valor, beneficiario, referencia, observacion],
  );
}

export async function cancelExpense(id: number, motivo: string): Promise<void> {
  const expenseId = requiredId(id, 'El egreso');
  const reason = cleanText(motivo, 500);
  if (!reason || reason.length < 3) throw new AppError('Escribe el motivo de la anulación.');

  const [result] = await getPool().execute<ResultSetHeader>(
    `UPDATE egresos SET anulado = 1, fecha_anulacion = NOW(), motivo_anulacion = ?
      WHERE id = ? AND anulado = 0`,
    [reason, expenseId],
  );

  if (!result.affectedRows) throw new AppError('El egreso no existe o ya está anulado.');
}

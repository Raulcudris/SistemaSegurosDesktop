import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { randomUUID } from 'node:crypto';

import { getPool } from '../db/connection';
import { AppError, assert } from '../lib/errors';
import {
  cleanText,
  idList,
  isoDate,
  limitedText,
  oneOf,
  optionalDocument,
  optionalId,
  optionalPhone,
  requiredId,
} from '../lib/validate';
import type {
  Cobro,
  Comprador,
  Egreso,
  EstadoOperacion,
  OperacionDetalle,
  OperacionListItem,
  OperationInput,
  OperationListParams,
  Paged,
  Pago,
  TramiteOperacion,
} from '../../shared/types';

export const ESTADOS: EstadoOperacion[] = ['BORRADOR', 'PENDIENTE', 'EN_PROCESO', 'FINALIZADO', 'ANULADO'];

const BASE_SELECT = `
  SELECT
    o.id,
    o.numero,
    DATE_FORMAT(o.fecha, '%Y-%m-%d') AS fecha,
    o.cliente_id,
    c.nombre AS cliente_nombre,
    o.vehiculo_id,
    v.placa,
    o.organismo_transito_id,
    ot.nombre AS organismo_nombre,
    o.recibo,
    o.estado,
    o.origen,
    o.anulada,
    o.fecha_estimada,
    o.cobro_conciliado,
    o.observaciones,
    o.motivo_anulacion,
    DATE_FORMAT(o.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
    DATE_FORMAT(o.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
    COALESCE(cob.total, 0) AS total_cobros,
    COALESCE(pag.total, 0) AS total_pagos,
    COALESCE(egr.total, 0) AS total_egresos,
    COALESCE(tr.nombres, '') AS tramites
  FROM operaciones o
  LEFT JOIN clientes c ON c.id = o.cliente_id
  LEFT JOIN vehiculos v ON v.id = o.vehiculo_id
  LEFT JOIN organismos_transito ot ON ot.id = o.organismo_transito_id
  LEFT JOIN (
    SELECT operacion_id, SUM(valor) AS total FROM operacion_cobros GROUP BY operacion_id
  ) cob ON cob.operacion_id = o.id
  LEFT JOIN (
    SELECT operacion_id, SUM(valor) AS total FROM pagos WHERE anulado = 0 GROUP BY operacion_id
  ) pag ON pag.operacion_id = o.id
  LEFT JOIN (
    SELECT operacion_id, SUM(valor) AS total FROM egresos WHERE anulado = 0 GROUP BY operacion_id
  ) egr ON egr.operacion_id = o.id
  LEFT JOIN (
    SELECT opt.operacion_id, GROUP_CONCAT(tt.nombre ORDER BY tt.nombre SEPARATOR ', ') AS nombres
      FROM operacion_tramites opt
      JOIN tipos_tramite tt ON tt.id = opt.tipo_tramite_id
     GROUP BY opt.operacion_id
  ) tr ON tr.operacion_id = o.id
`;

function mapOperation(row: RowDataPacket): OperacionListItem {
  const totalCobros = Number(row.total_cobros ?? 0);
  const totalPagos = Number(row.total_pagos ?? 0);

  return {
    id: Number(row.id),
    numero: String(row.numero),
    fecha: String(row.fecha),
    clienteId: row.cliente_id === null ? null : Number(row.cliente_id),
    clienteNombre: row.cliente_nombre ?? null,
    vehiculoId: row.vehiculo_id === null ? null : Number(row.vehiculo_id),
    placa: row.placa ?? null,
    organismoId: row.organismo_transito_id === null ? null : Number(row.organismo_transito_id),
    organismoNombre: row.organismo_nombre ?? null,
    recibo: row.recibo ?? null,
    estado: row.estado as EstadoOperacion,
    origen: String(row.origen ?? 'SISTEMA'),
    anulada: Boolean(row.anulada),
    fechaEstimada: Boolean(row.fecha_estimada),
    cobroConciliado: Boolean(row.cobro_conciliado),
    totalCobros,
    totalPagos,
    totalEgresos: Number(row.total_egresos ?? 0),
    saldo: Math.max(0, Math.round((totalCobros - totalPagos) * 100) / 100),
    tramites: String(row.tramites ?? ''),
  };
}

export async function listOperations(params: OperationListParams): Promise<Paged<OperacionListItem>> {
  const pool = getPool();
  const page = Math.max(1, Math.trunc(Number(params.page) || 1));
  const pageSize = Math.min(100, Math.max(5, Math.trunc(Number(params.pageSize) || 20)));

  const conditions: string[] = [];
  const values: unknown[] = [];

  const search = cleanText(params.search, 100);
  if (search) {
    conditions.push('(o.numero LIKE ? OR o.recibo LIKE ? OR c.nombre LIKE ? OR v.placa LIKE ?)');
    const like = `%${search}%`;
    values.push(like, like, like, like);
  }

  if (params.estado) {
    if (params.estado === 'ANULADO') {
      conditions.push(`(o.estado = 'ANULADO' OR o.anulada = 1)`);
    } else {
      conditions.push('o.estado = ? AND o.anulada = 0');
      values.push(params.estado);
    }
  }

  if (params.desde) {
    conditions.push('o.fecha >= ?');
    values.push(params.desde);
  }
  if (params.hasta) {
    conditions.push('o.fecha <= ?');
    values.push(params.hasta);
  }

  if (params.soloConSaldo) {
    conditions.push(`o.anulada = 0 AND o.estado <> 'ANULADO'`);
    conditions.push(`(
      SELECT COALESCE(SUM(oc.valor), 0) FROM operacion_cobros oc WHERE oc.operacion_id = o.id
    ) > (
      SELECT COALESCE(SUM(pg.valor), 0) FROM pagos pg WHERE pg.operacion_id = o.id AND pg.anulado = 0
    )`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM operaciones o
       LEFT JOIN clientes c ON c.id = o.cliente_id
       LEFT JOIN vehiculos v ON v.id = o.vehiculo_id
       ${where}`,
    values,
  );

  const total = Number(countRows[0]?.total ?? 0);
  const offset = (page - 1) * pageSize;

  const [rows] = await pool.query<RowDataPacket[]>(
    `${BASE_SELECT} ${where} ORDER BY o.fecha DESC, o.id DESC LIMIT ${pageSize} OFFSET ${offset}`,
    values,
  );

  return { items: rows.map(mapOperation), total, page, pageSize };
}

export async function getOperation(id: number): Promise<OperacionDetalle> {
  const pool = getPool();
  const operationId = requiredId(id, 'La operación');

  const [rows] = await pool.query<RowDataPacket[]>(`${BASE_SELECT} WHERE o.id = ? LIMIT 1`, [operationId]);
  const row = rows[0];
  if (!row) throw new AppError('La operación no existe.');

  const [cobrosRows] = await pool.query<RowDataPacket[]>(
    `SELECT oc.id, oc.concepto_cobro_id, cc.nombre, oc.valor, oc.observacion
       FROM operacion_cobros oc
       JOIN conceptos_cobro cc ON cc.id = oc.concepto_cobro_id
      WHERE oc.operacion_id = ?
      ORDER BY cc.id`,
    [operationId],
  );

  const [pagosRows] = await pool.query<RowDataPacket[]>(
    `SELECT p.id, p.medio_pago_id, mp.nombre AS medio, p.valor, p.referencia,
            p.observacion, p.anulado, p.motivo_anulacion,
            DATE_FORMAT(p.fecha, '%Y-%m-%d %H:%i') AS fecha,
            DATE_FORMAT(p.fecha_anulacion, '%Y-%m-%d %H:%i') AS fecha_anulacion
       FROM pagos p
       JOIN medios_pago mp ON mp.id = p.medio_pago_id
      WHERE p.operacion_id = ?
      ORDER BY p.fecha DESC, p.id DESC`,
    [operationId],
  );

  const [egresosRows] = await pool.query<RowDataPacket[]>(
    `SELECT e.id, e.concepto_egreso_id, ce.nombre, e.valor, e.beneficiario,
            e.referencia, e.observacion, e.anulado,
            DATE_FORMAT(e.fecha, '%Y-%m-%d %H:%i') AS fecha
       FROM egresos e
       JOIN conceptos_egreso ce ON ce.id = e.concepto_egreso_id
      WHERE e.operacion_id = ?
      ORDER BY e.fecha DESC, e.id DESC`,
    [operationId],
  );

  const [tramitesRows] = await pool.query<RowDataPacket[]>(
    `SELECT opt.id, opt.tipo_tramite_id, tt.nombre, opt.descripcion_historica, opt.observaciones
       FROM operacion_tramites opt
       JOIN tipos_tramite tt ON tt.id = opt.tipo_tramite_id
      WHERE opt.operacion_id = ?
      ORDER BY tt.nombre`,
    [operationId],
  );

  const [compradorRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, nombre, documento, telefono FROM operacion_compradores WHERE operacion_id = ? LIMIT 1`,
    [operationId],
  );

  const base = mapOperation(row);

  const cobros: Cobro[] = cobrosRows.map((item) => ({
    id: Number(item.id),
    conceptoId: Number(item.concepto_cobro_id),
    concepto: String(item.nombre),
    valor: Number(item.valor),
    observacion: item.observacion ?? null,
  }));

  const pagos: Pago[] = pagosRows.map((item) => ({
    id: Number(item.id),
    operacionId: operationId,
    operacionNumero: base.numero,
    clienteNombre: base.clienteNombre,
    placa: base.placa,
    fecha: String(item.fecha),
    medioPagoId: Number(item.medio_pago_id),
    medioPago: String(item.medio),
    valor: Number(item.valor),
    referencia: item.referencia ?? null,
    observacion: item.observacion ?? null,
    anulado: Boolean(item.anulado),
    fechaAnulacion: item.fecha_anulacion ? String(item.fecha_anulacion) : null,
    motivoAnulacion: item.motivo_anulacion ?? null,
  }));

  const egresos: Egreso[] = egresosRows.map((item) => ({
    id: Number(item.id),
    operacionId: operationId,
    operacionNumero: base.numero,
    clienteNombre: base.clienteNombre,
    placa: base.placa,
    conceptoId: Number(item.concepto_egreso_id),
    concepto: String(item.nombre),
    fecha: String(item.fecha),
    valor: Number(item.valor),
    beneficiario: item.beneficiario ?? null,
    referencia: item.referencia ?? null,
    observacion: item.observacion ?? null,
    anulado: Boolean(item.anulado),
  }));

  const tramitesLista: TramiteOperacion[] = tramitesRows.map((item) => ({
    id: Number(item.id),
    tipoTramiteId: Number(item.tipo_tramite_id),
    nombre: String(item.nombre),
    descripcionHistorica: item.descripcion_historica ?? null,
    observaciones: item.observaciones ?? null,
  }));

  const comprador: Comprador | null = compradorRows[0]
    ? {
        id: Number(compradorRows[0].id),
        nombre: compradorRows[0].nombre ?? null,
        documento: compradorRows[0].documento ?? null,
        telefono: compradorRows[0].telefono ?? null,
      }
    : null;

  return {
    ...base,
    observaciones: row.observaciones ?? null,
    motivoAnulacion: row.motivo_anulacion ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    tramitesLista,
    cobros,
    pagos,
    egresos,
    comprador,
  };
}

function validateOperationInput(input: OperationInput) {
  const fecha = isoDate(input.fecha, 'La fecha');
  const estado = oneOf(input.estado, ESTADOS, 'El estado');
  const clienteId = optionalId(input.clienteId, 'El cliente');
  const vehiculoId = optionalId(input.vehiculoId, 'El vehículo');
  const organismoId = optionalId(input.organismoId, 'El organismo de tránsito');
  const recibo = limitedText(input.recibo, 'El recibo', 80);
  const observaciones = limitedText(input.observaciones, 'Las observaciones', 4000);

  const comprador = input.comprador
    ? {
        nombre: limitedText(input.comprador.nombre, 'El nombre del comprador', 200),
        documento: optionalDocument(input.comprador.documento, 'El documento del comprador'),
        telefono: optionalPhone(input.comprador.telefono, 'El teléfono del comprador'),
      }
    : null;

  if (comprador && (comprador.documento || comprador.telefono) && !comprador.nombre) {
    throw new AppError('El nombre del comprador es obligatorio cuando se registran documento o teléfono.');
  }
  if (comprador?.nombre && comprador.nombre.length < 2) {
    throw new AppError('El nombre del comprador debe tener al menos 2 caracteres.');
  }

  return {
    fecha,
    estado,
    clienteId,
    vehiculoId,
    organismoId,
    recibo,
    observaciones,
    tramites: idList(input.tramites ?? [], 'Los trámites'),
    comprador: comprador && (comprador.nombre || comprador.documento || comprador.telefono) ? comprador : null,
  };
}

async function assertReferences(connection: PoolConnection, data: ReturnType<typeof validateOperationInput>) {
  if (data.clienteId) {
    const [rows] = await connection.query<RowDataPacket[]>('SELECT id FROM clientes WHERE id = ? LIMIT 1', [data.clienteId]);
    if (!rows[0]) throw new AppError('El cliente seleccionado no existe.');
  }
  if (data.vehiculoId) {
    const [rows] = await connection.query<RowDataPacket[]>('SELECT id FROM vehiculos WHERE id = ? LIMIT 1', [data.vehiculoId]);
    if (!rows[0]) throw new AppError('El vehículo seleccionado no existe.');
  }
  if (data.organismoId) {
    const [rows] = await connection.query<RowDataPacket[]>('SELECT id FROM organismos_transito WHERE id = ? LIMIT 1', [data.organismoId]);
    if (!rows[0]) throw new AppError('El organismo de tránsito seleccionado no existe.');
  }
  if (data.tramites.length) {
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT id FROM tipos_tramite WHERE id IN (${data.tramites.map(() => '?').join(',')})`,
      data.tramites,
    );
    if (rows.length !== data.tramites.length) throw new AppError('Uno de los trámites seleccionados no existe.');
  }
}

async function replaceTramites(connection: PoolConnection, operationId: number, tramites: number[]) {
  await connection.query('DELETE FROM operacion_tramites WHERE operacion_id = ?', [operationId]);
  for (const tramiteId of tramites) {
    await connection.query('INSERT INTO operacion_tramites (operacion_id, tipo_tramite_id) VALUES (?, ?)', [operationId, tramiteId]);
  }
}

async function saveComprador(
  connection: PoolConnection,
  operationId: number,
  comprador: { nombre: string | null; documento: string | null; telefono: string | null } | null,
) {
  if (!comprador) {
    await connection.query('DELETE FROM operacion_compradores WHERE operacion_id = ?', [operationId]);
    return;
  }

  await connection.query(
    `INSERT INTO operacion_compradores (operacion_id, nombre, documento, telefono)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), documento = VALUES(documento), telefono = VALUES(telefono)`,
    [operationId, comprador.nombre, comprador.documento, comprador.telefono],
  );
}

export async function createOperation(input: OperationInput): Promise<{ id: number; numero: string }> {
  const data = validateOperationInput(input);
  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();
    await assertReferences(connection, data);

    const temporary = `TMP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO operaciones
        (numero, fecha, cliente_id, vehiculo_id, organismo_transito_id, recibo, estado, origen, observaciones)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'SISTEMA', ?)`,
      [
        temporary,
        data.fecha,
        data.clienteId,
        data.vehiculoId,
        data.organismoId,
        data.recibo,
        data.estado,
        data.observaciones,
      ],
    );

    const id = Number(result.insertId);
    const numero = `OP-${String(id).padStart(6, '0')}`;
    await connection.query('UPDATE operaciones SET numero = ? WHERE id = ?', [numero, id]);

    await replaceTramites(connection, id, data.tramites);
    await saveComprador(connection, id, data.comprador);

    await connection.commit();
    return { id, numero };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateOperation(id: number, input: OperationInput): Promise<void> {
  const operationId = requiredId(id, 'La operación');
  const data = validateOperationInput(input);
  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<RowDataPacket[]>('SELECT id, anulada FROM operaciones WHERE id = ? FOR UPDATE', [operationId]);
    if (!rows[0]) throw new AppError('La operación no existe.');
    if (rows[0].anulada) throw new AppError('No se puede editar una operación anulada.');

    await assertReferences(connection, data);

    await connection.query(
      `UPDATE operaciones
          SET fecha = ?, cliente_id = ?, vehiculo_id = ?, organismo_transito_id = ?,
              recibo = ?, estado = ?, observaciones = ?
        WHERE id = ?`,
      [
        data.fecha,
        data.clienteId,
        data.vehiculoId,
        data.organismoId,
        data.recibo,
        data.estado,
        data.observaciones,
        operationId,
      ],
    );

    await replaceTramites(connection, operationId, data.tramites);
    await saveComprador(connection, operationId, data.comprador);

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function annulOperation(id: number, motivo: string): Promise<void> {
  const operationId = requiredId(id, 'La operación');
  const reason = cleanText(motivo, 500);
  assert(reason && reason.length >= 3, 'Escribe el motivo de la anulación.');

  const [result] = await getPool().query<ResultSetHeader>(
    `UPDATE operaciones
        SET estado = 'ANULADO', anulada = 1, fecha_anulacion = NOW(), motivo_anulacion = ?
      WHERE id = ? AND anulada = 0`,
    [reason, operationId],
  );

  if (result.affectedRows === 0) {
    throw new AppError('La operación no existe o ya está anulada.');
  }
}

export async function saveCharges(
  id: number,
  items: Array<{ conceptoId: number; valor: number }>,
): Promise<void> {
  const operationId = requiredId(id, 'La operación');
  const normalized = new Map<number, number>();

  for (const item of items) {
    const conceptoId = requiredId(item.conceptoId, 'El concepto');
    const valor = Number(item.valor);
    if (!Number.isFinite(valor) || valor < 0) throw new AppError('Los valores de cobro no pueden ser negativos.');
    normalized.set(conceptoId, Math.round(valor * 100) / 100);
  }

  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();

    const [operationRows] = await connection.query<RowDataPacket[]>(
      'SELECT id, anulada FROM operaciones WHERE id = ? FOR UPDATE',
      [operationId],
    );
    if (!operationRows[0]) throw new AppError('La operación no existe.');
    if (operationRows[0].anulada) throw new AppError('No se puede liquidar una operación anulada.');

    const [conceptRows] = await connection.query<RowDataPacket[]>('SELECT id FROM conceptos_cobro');
    const validConcepts = new Set(conceptRows.map((row) => Number(row.id)));
    for (const conceptoId of normalized.keys()) {
      if (!validConcepts.has(conceptoId)) throw new AppError('Uno de los conceptos de cobro no existe.');
    }

    const [existingRows] = await connection.query<RowDataPacket[]>(
      'SELECT concepto_cobro_id, observacion FROM operacion_cobros WHERE operacion_id = ?',
      [operationId],
    );
    const observations = new Map<number, string | null>(
      existingRows.map((row) => [Number(row.concepto_cobro_id), row.observacion ?? null]),
    );

    await connection.query('DELETE FROM operacion_cobros WHERE operacion_id = ?', [operationId]);

    for (const [conceptoId, valor] of normalized) {
      if (valor <= 0) continue;
      await connection.query(
        `INSERT INTO operacion_cobros (operacion_id, concepto_cobro_id, valor, observacion)
         VALUES (?, ?, ?, ?)`,
        [operationId, conceptoId, valor, observations.get(conceptoId) ?? null],
      );
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

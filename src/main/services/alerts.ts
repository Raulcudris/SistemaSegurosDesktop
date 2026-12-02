import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { AppError } from '../lib/errors';
import {
  cleanText,
  isoDate,
  limitedText,
  oneOf,
  optionalId,
  optionalPhone,
  requiredId,
  requiredText,
} from '../lib/validate';
import type {
  AlertasResumen,
  DashboardVencimientos,
  Paged,
  RenovarVencimientoInput,
  RenovarVencimientoResult,
  Vencimiento,
  VencimientoEstado,
  VencimientoInput,
  VencimientoListParams,
  VencimientoVista,
} from '../../shared/types';

const VISTAS: VencimientoVista[] = [
  'ACTIVOS',
  'VENCIDOS',
  'HOY',
  'PROXIMOS7',
  'PROXIMOS30',
  'CONTACTADOS',
  'RENOVADOS',
  'DESCARTADOS',
  'TODOS',
];

const BASE_SELECT = `
  SELECT
    v.id,
    v.cliente_id,
    c.nombre AS cliente_nombre,
    c.documento AS cliente_documento,
    v.vehiculo_id,
    veh.placa,
    veh.marca,
    v.tipo_servicio,
    v.descripcion,
    DATE_FORMAT(v.fecha_vencimiento, '%Y-%m-%d') AS fecha_vencimiento,
    v.dias_aviso,
    v.estado,
    COALESCE(
      v.telefono,
      (SELECT t.numero FROM cliente_telefonos t
        WHERE t.cliente_id = c.id
        ORDER BY t.principal DESC, t.id ASC LIMIT 1)
    ) AS telefono,
    (SELECT t.numero FROM cliente_telefonos t
      WHERE t.cliente_id = c.id
      ORDER BY t.principal DESC, t.id ASC LIMIT 1) AS telefono_cliente,
    v.telefono AS telefono_alterno,
    v.notas,
    v.motivo_descarte,
    DATE_FORMAT(v.ultimo_contacto, '%Y-%m-%d %H:%i') AS ultimo_contacto,
    DATE_FORMAT(v.fecha_renovacion, '%Y-%m-%d %H:%i') AS fecha_renovacion,
    DATEDIFF(v.fecha_vencimiento, CURDATE()) AS dias_restantes,
    DATE_FORMAT(v.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
    DATE_FORMAT(v.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
  FROM vencimientos v
  JOIN clientes c ON c.id = v.cliente_id
  LEFT JOIN vehiculos veh ON veh.id = v.vehiculo_id
`;

function mapVencimiento(row: RowDataPacket): Vencimiento {
  return {
    id: Number(row.id),
    clienteId: Number(row.cliente_id),
    clienteNombre: String(row.cliente_nombre),
    clienteDocumento: row.cliente_documento ?? null,
    vehiculoId: row.vehiculo_id === null ? null : Number(row.vehiculo_id),
    placa: row.placa ?? null,
    marca: row.marca ?? null,
    tipoServicio: String(row.tipo_servicio),
    descripcion: row.descripcion ?? null,
    fechaVencimiento: String(row.fecha_vencimiento),
    diasAviso: Number(row.dias_aviso ?? 30),
    estado: row.estado as VencimientoEstado,
    telefono: row.telefono ?? null,
    telefonoCliente: row.telefono_cliente ?? null,
    telefonoAlterno: row.telefono_alterno ?? null,
    notas: row.notas ?? null,
    motivoDescarte: row.motivo_descarte ?? null,
    ultimoContacto: row.ultimo_contacto ?? null,
    fechaRenovacion: row.fecha_renovacion ?? null,
    diasRestantes: Number(row.dias_restantes ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function normalizeInput(input: VencimientoInput) {
  const dias = Number(input.diasAviso);
  if (!Number.isInteger(dias) || dias < 0 || dias > 365) {
    throw new AppError('La anticipación del aviso debe estar entre 0 y 365 días.');
  }

  return {
    clienteId: requiredId(input.clienteId, 'El cliente'),
    vehiculoId: optionalId(input.vehiculoId, 'El vehículo'),
    tipoServicio: requiredText(input.tipoServicio, 'El servicio', 60),
    descripcion: limitedText(input.descripcion, 'El detalle', 200),
    fechaVencimiento: isoDate(input.fechaVencimiento, 'La fecha de vencimiento'),
    diasAviso: dias,
    telefono: optionalPhone(input.telefono, 'El teléfono de contacto'),
    notas: limitedText(input.notas, 'Las notas', 4000),
  };
}

async function assertReferences(data: ReturnType<typeof normalizeInput>): Promise<void> {
  const pool = getPool();

  const [clientRows] = await pool.query<RowDataPacket[]>('SELECT id FROM clientes WHERE id = ? LIMIT 1', [
    data.clienteId,
  ]);
  if (!clientRows[0]) throw new AppError('El cliente seleccionado no existe.');

  if (data.vehiculoId) {
    const [vehicleRows] = await pool.query<RowDataPacket[]>('SELECT id FROM vehiculos WHERE id = ? LIMIT 1', [
      data.vehiculoId,
    ]);
    if (!vehicleRows[0]) throw new AppError('El vehículo seleccionado no existe.');
  }
}

async function findDuplicate(
  data: Pick<ReturnType<typeof normalizeInput>, 'clienteId' | 'vehiculoId' | 'tipoServicio' | 'fechaVencimiento'>,
  excludeId: number | null = null,
  connection: Pool | PoolConnection = getPool(),
): Promise<number | null> {
  const [rows] = await connection.query<RowDataPacket[]>(
    `SELECT id
       FROM vencimientos
      WHERE cliente_id = ?
        AND vehiculo_id <=> ?
        AND tipo_servicio = ?
        AND fecha_vencimiento = ?
        ${excludeId ? 'AND id <> ?' : ''}
      LIMIT 1`,
    [data.clienteId, data.vehiculoId, data.tipoServicio, data.fechaVencimiento, ...(excludeId ? [excludeId] : [])],
  );

  return rows[0] ? Number(rows[0].id) : null;
}

export async function listVencimientos(params: VencimientoListParams): Promise<Paged<Vencimiento>> {
  const pool = getPool();
  const page = Math.max(1, Math.trunc(Number(params.page) || 1));
  const pageSize = Math.min(100, Math.max(5, Math.trunc(Number(params.pageSize) || 20)));
  const vista = oneOf(params.vista ?? 'ACTIVOS', VISTAS, 'La vista');

  const conditions: string[] = [];
  const values: unknown[] = [];

  switch (vista) {
    case 'ACTIVOS':
      conditions.push(`v.estado IN ('PENDIENTE', 'CONTACTADO')`);
      break;
    case 'VENCIDOS':
      conditions.push(`v.estado IN ('PENDIENTE', 'CONTACTADO') AND v.fecha_vencimiento < CURDATE()`);
      break;
    case 'HOY':
      conditions.push(`v.estado IN ('PENDIENTE', 'CONTACTADO') AND v.fecha_vencimiento = CURDATE()`);
      break;
    case 'PROXIMOS7':
      conditions.push(
        `v.estado IN ('PENDIENTE', 'CONTACTADO') AND v.fecha_vencimiento > CURDATE()
         AND v.fecha_vencimiento <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)`,
      );
      break;
    case 'PROXIMOS30':
      conditions.push(
        `v.estado IN ('PENDIENTE', 'CONTACTADO') AND v.fecha_vencimiento > CURDATE()
         AND v.fecha_vencimiento <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)`,
      );
      break;
    case 'CONTACTADOS':
      conditions.push(`v.estado = 'CONTACTADO'`);
      break;
    case 'RENOVADOS':
      conditions.push(`v.estado = 'RENOVADO'`);
      break;
    case 'DESCARTADOS':
      conditions.push(`v.estado = 'DESCARTADO'`);
      break;
    case 'TODOS':
      break;
  }

  const search = cleanText(params.search, 100);
  if (search) {
    conditions.push(
      `(c.nombre LIKE ? OR c.documento LIKE ? OR veh.placa LIKE ? OR v.tipo_servicio LIKE ?
        OR v.descripcion LIKE ? OR v.telefono LIKE ? OR v.notas LIKE ?
        OR EXISTS (SELECT 1 FROM cliente_telefonos t WHERE t.cliente_id = c.id AND t.numero LIKE ?))`,
    );
    const like = `%${search}%`;
    values.push(like, like, like, like, like, like, like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM vencimientos v
       JOIN clientes c ON c.id = v.cliente_id
       LEFT JOIN vehiculos veh ON veh.id = v.vehiculo_id
       ${where}`,
    values,
  );

  const total = Number(countRows[0]?.total ?? 0);
  const offset = (page - 1) * pageSize;
  const order =
    vista === 'RENOVADOS' || vista === 'DESCARTADOS'
      ? 'COALESCE(v.fecha_renovacion, v.updated_at) DESC, v.id DESC'
      : vista === 'TODOS'
        ? `CASE WHEN v.estado IN ('PENDIENTE', 'CONTACTADO') THEN 0 ELSE 1 END,
           v.fecha_vencimiento ASC, v.id ASC`
        : 'v.fecha_vencimiento ASC, v.id ASC';

  const [rows] = await pool.query<RowDataPacket[]>(
    `${BASE_SELECT} ${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${offset}`,
    values,
  );

  return { items: rows.map(mapVencimiento), total, page, pageSize };
}

export async function getVencimiento(id: number): Promise<Vencimiento> {
  const [rows] = await getPool().query<RowDataPacket[]>(`${BASE_SELECT} WHERE v.id = ? LIMIT 1`, [
    requiredId(id, 'El vencimiento'),
  ]);
  if (!rows[0]) throw new AppError('El vencimiento no existe.');
  return mapVencimiento(rows[0]);
}

export async function createVencimiento(input: VencimientoInput): Promise<Vencimiento> {
  const data = normalizeInput(input);
  await assertReferences(data);

  if (await findDuplicate(data)) {
    throw new AppError('Ya existe un vencimiento para ese cliente, vehículo, servicio y fecha.');
  }

  try {
    const [result] = await getPool().execute<ResultSetHeader>(
      `INSERT INTO vencimientos
        (cliente_id, vehiculo_id, tipo_servicio, descripcion, fecha_vencimiento,
         dias_aviso, estado, telefono, notas)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDIENTE', ?, ?)`,
      [
        data.clienteId,
        data.vehiculoId,
        data.tipoServicio,
        data.descripcion,
        data.fechaVencimiento,
        data.diasAviso,
        data.telefono,
        data.notas,
      ],
    );
    return getVencimiento(Number(result.insertId));
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError('Ya existe un vencimiento para ese cliente, vehículo, servicio y fecha.');
    }
    throw error;
  }
}

export async function updateVencimiento(id: number, input: VencimientoInput): Promise<void> {
  const vencimientoId = requiredId(id, 'El vencimiento');
  const data = normalizeInput(input);
  await assertReferences(data);

  if (await findDuplicate(data, vencimientoId)) {
    throw new AppError('Ya existe otro vencimiento para ese cliente, vehículo, servicio y fecha.');
  }

  try {
    const [result] = await getPool().execute<ResultSetHeader>(
      `UPDATE vencimientos
          SET cliente_id = ?, vehiculo_id = ?, tipo_servicio = ?, descripcion = ?,
              fecha_vencimiento = ?, dias_aviso = ?, telefono = ?, notas = ?
        WHERE id = ?`,
      [
        data.clienteId,
        data.vehiculoId,
        data.tipoServicio,
        data.descripcion,
        data.fechaVencimiento,
        data.diasAviso,
        data.telefono,
        data.notas,
        vencimientoId,
      ],
    );

    if (result.affectedRows === 0) {
      const [exists] = await getPool().query<RowDataPacket[]>('SELECT id FROM vencimientos WHERE id = ? LIMIT 1', [
        vencimientoId,
      ]);
      if (!exists[0]) throw new AppError('El vencimiento no existe.');
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError('Ya existe otro vencimiento para ese cliente, vehículo, servicio y fecha.');
    }
    throw error;
  }
}

async function getEstado(id: number): Promise<VencimientoEstado> {
  const [rows] = await getPool().query<RowDataPacket[]>('SELECT estado FROM vencimientos WHERE id = ? LIMIT 1', [
    id,
  ]);
  if (!rows[0]) throw new AppError('El vencimiento no existe.');
  return rows[0].estado as VencimientoEstado;
}

export async function markContacted(id: number): Promise<void> {
  const vencimientoId = requiredId(id, 'El vencimiento');
  const estado = await getEstado(vencimientoId);

  if (estado !== 'PENDIENTE' && estado !== 'CONTACTADO') {
    throw new AppError('Solo se pueden contactar alertas pendientes o ya contactadas.');
  }

  await getPool().query(
    `UPDATE vencimientos
        SET estado = 'CONTACTADO', ultimo_contacto = NOW()
      WHERE id = ?`,
    [vencimientoId],
  );
}

export async function dismissVencimiento(id: number, motivo: string): Promise<void> {
  const vencimientoId = requiredId(id, 'El vencimiento');
  const reason = requiredText(motivo, 'El motivo', 300);
  const estado = await getEstado(vencimientoId);

  if (estado === 'RENOVADO') {
    throw new AppError('No se puede descartar una alerta que ya fue renovada.');
  }

  await getPool().query(
    `UPDATE vencimientos
        SET estado = 'DESCARTADO', motivo_descarte = ?
      WHERE id = ?`,
    [reason, vencimientoId],
  );
}

export async function reopenVencimiento(id: number): Promise<void> {
  const vencimientoId = requiredId(id, 'El vencimiento');
  const estado = await getEstado(vencimientoId);

  if (estado !== 'CONTACTADO' && estado !== 'DESCARTADO') {
    throw new AppError('Solo se pueden reabrir alertas contactadas o descartadas.');
  }

  await getPool().query(
    `UPDATE vencimientos
        SET estado = 'PENDIENTE', motivo_descarte = NULL
      WHERE id = ?`,
    [vencimientoId],
  );
}

export async function renewVencimiento(
  id: number,
  input: RenovarVencimientoInput,
): Promise<RenovarVencimientoResult> {
  const vencimientoId = requiredId(id, 'El vencimiento');
  const proximaFecha = input.proximaFecha ? isoDate(input.proximaFecha, 'La próxima fecha de vencimiento') : null;
  const notas = limitedText(input.notas, 'Las notas', 4000);

  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT id, cliente_id, vehiculo_id, tipo_servicio, descripcion, fecha_vencimiento,
              dias_aviso, estado, telefono, notas
         FROM vencimientos
        WHERE id = ?
        FOR UPDATE`,
      [vencimientoId],
    );
    const current = rows[0];
    if (!current) throw new AppError('El vencimiento no existe.');
    if (current.estado === 'RENOVADO') throw new AppError('Este vencimiento ya fue marcado como renovado.');

    const currentDate = String(current.fecha_vencimiento).slice(0, 10);
    if (proximaFecha && proximaFecha === currentDate) {
      throw new AppError('La próxima fecha debe ser diferente a la fecha actual del vencimiento.');
    }

    if (proximaFecha) {
      const duplicate = await findDuplicate(
        {
          clienteId: Number(current.cliente_id),
          vehiculoId: current.vehiculo_id === null ? null : Number(current.vehiculo_id),
          tipoServicio: String(current.tipo_servicio),
          fechaVencimiento: proximaFecha,
        },
        null,
        connection,
      );
      if (duplicate) {
        throw new AppError('Ya existe un vencimiento para ese cliente, vehículo, servicio y próxima fecha.');
      }
    }

    await connection.query(
      `UPDATE vencimientos
          SET estado = 'RENOVADO', fecha_renovacion = NOW(),
              ultimo_contacto = COALESCE(ultimo_contacto, NOW())
        WHERE id = ?`,
      [vencimientoId],
    );

    let proximoId: number | null = null;

    if (proximaFecha) {
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO vencimientos
          (cliente_id, vehiculo_id, tipo_servicio, descripcion, fecha_vencimiento,
           dias_aviso, estado, telefono, notas)
         VALUES (?, ?, ?, ?, ?, ?, 'PENDIENTE', ?, ?)`,
        [
          Number(current.cliente_id),
          current.vehiculo_id === null ? null : Number(current.vehiculo_id),
          String(current.tipo_servicio),
          current.descripcion ?? null,
          proximaFecha,
          Number(current.dias_aviso ?? 30),
          current.telefono ?? null,
          notas ?? current.notas ?? null,
        ],
      );
      proximoId = Number(result.insertId);
    }

    await connection.commit();
    return { proximoId };
  } catch (error) {
    await connection.rollback();
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError('Ya existe un vencimiento para ese cliente, vehículo, servicio y próxima fecha.');
    }
    throw error;
  } finally {
    connection.release();
  }
}

export async function getAlertasResumen(): Promise<AlertasResumen> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS total,
       COALESCE(SUM(estado IN ('PENDIENTE', 'CONTACTADO')), 0) AS activos,
       COALESCE(SUM(estado IN ('PENDIENTE', 'CONTACTADO') AND fecha_vencimiento < CURDATE()), 0) AS vencidos,
       COALESCE(SUM(estado IN ('PENDIENTE', 'CONTACTADO') AND fecha_vencimiento = CURDATE()), 0) AS hoy,
       COALESCE(SUM(estado IN ('PENDIENTE', 'CONTACTADO')
         AND fecha_vencimiento > CURDATE()
         AND fecha_vencimiento <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)), 0) AS proximos7,
       COALESCE(SUM(estado IN ('PENDIENTE', 'CONTACTADO')
         AND fecha_vencimiento > CURDATE()
         AND fecha_vencimiento <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)), 0) AS proximos30,
       COALESCE(SUM(estado = 'CONTACTADO'), 0) AS contactados,
       COALESCE(SUM(estado = 'RENOVADO'), 0) AS renovados,
       COALESCE(SUM(estado = 'RENOVADO'
         AND fecha_renovacion >= DATE_FORMAT(CURDATE(), '%Y-%m-01')), 0) AS renovados_mes,
       COALESCE(SUM(estado = 'DESCARTADO'), 0) AS descartados
     FROM vencimientos`,
  );

  const row = rows[0] ?? {};
  const vencidos = Number(row.vencidos ?? 0);
  const hoy = Number(row.hoy ?? 0);
  const proximos7 = Number(row.proximos7 ?? 0);

  return {
    activos: Number(row.activos ?? 0),
    vencidos,
    hoy,
    proximos7,
    proximos30: Number(row.proximos30 ?? 0),
    contactados: Number(row.contactados ?? 0),
    renovados: Number(row.renovados ?? 0),
    renovadosMes: Number(row.renovados_mes ?? 0),
    descartados: Number(row.descartados ?? 0),
    criticos: vencidos + hoy + proximos7,
    total: Number(row.total ?? 0),
  };
}

export async function getProximosVencimientos(limit = 5): Promise<Vencimiento[]> {
  const safeLimit = Math.min(20, Math.max(1, Math.trunc(Number(limit) || 5)));
  const [rows] = await getPool().query<RowDataPacket[]>(
    `${BASE_SELECT}
      WHERE v.estado IN ('PENDIENTE', 'CONTACTADO')
        AND v.fecha_vencimiento <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
      ORDER BY v.fecha_vencimiento ASC, v.id ASC
      LIMIT ${safeLimit}`,
  );

  return rows.map(mapVencimiento);
}

export async function getDashboardVencimientos(): Promise<DashboardVencimientos> {
  const [resumen, proximos] = await Promise.all([getAlertasResumen(), getProximosVencimientos(5)]);
  return { resumen, proximos };
}

export interface AlertNotificationSummary {
  total: number;
  vencidos: number;
  hoy: number;
  proximos7: number;
  detalle: string;
}

/**
 * Resumen para el aviso nativo del sistema. Cada alerta entra cuando llega a
 * su propia anticipación (`dias_aviso`) y las vencidas siempre cuentan.
 */
export async function getAlertNotificationSummary(): Promise<AlertNotificationSummary> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS total,
       COALESCE(SUM(fecha_vencimiento < CURDATE()), 0) AS vencidos,
       COALESCE(SUM(fecha_vencimiento = CURDATE()), 0) AS hoy,
       COALESCE(SUM(fecha_vencimiento > CURDATE()
         AND fecha_vencimiento <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)), 0) AS proximos7
     FROM vencimientos
     WHERE estado IN ('PENDIENTE', 'CONTACTADO')
       AND fecha_vencimiento <= DATE_ADD(CURDATE(), INTERVAL dias_aviso DAY)`,
  );

  const row = rows[0] ?? {};
  const total = Number(row.total ?? 0);
  const vencidos = Number(row.vencidos ?? 0);
  const hoy = Number(row.hoy ?? 0);
  const proximos7 = Number(row.proximos7 ?? 0);
  const restantes = Math.max(0, total - vencidos - hoy - proximos7);

  const parts: string[] = [];
  if (vencidos) parts.push(`${vencidos} vencido${vencidos === 1 ? '' : 's'}`);
  if (hoy) parts.push(`${hoy} para hoy`);
  if (proximos7) parts.push(`${proximos7} en los próximos 7 días`);
  if (restantes) parts.push(`${restantes} más en los próximos días`);

  return {
    total,
    vencidos,
    hoy,
    proximos7,
    detalle:
      total === 0
        ? 'No hay vencimientos próximos.'
        : `${total} ${total === 1 ? 'servicio requiere' : 'servicios requieren'} seguimiento. ${parts.join(', ')}.`,
  };
}

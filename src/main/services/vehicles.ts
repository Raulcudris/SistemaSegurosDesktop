import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import { getPool } from '../db/connection';
import { AppError } from '../lib/errors';
import { cleanText, limitedText, optionalVin, requiredId, requiredPlate } from '../lib/validate';
import type { Paged, Vehiculo, VehicleInput } from '../../shared/types';

const VEHICLE_SELECT = `
  SELECT
    v.id,
    v.placa,
    v.marca,
    v.linea,
    v.modelo,
    v.anio,
    v.vin,
    v.clase,
    v.servicio,
    v.observaciones,
    v.activo,
    DATE_FORMAT(v.created_at, '%Y-%m-%d') AS created_at,
    (SELECT COUNT(*) FROM operaciones o WHERE o.vehiculo_id = v.id) AS operaciones
  FROM vehiculos v
`;

function mapVehicle(row: RowDataPacket): Vehiculo {
  return {
    id: Number(row.id),
    placa: String(row.placa),
    marca: row.marca ?? null,
    linea: row.linea ?? null,
    modelo: row.modelo ?? null,
    anio: row.anio === null ? null : Number(row.anio),
    vin: row.vin ?? null,
    clase: row.clase ?? null,
    servicio: row.servicio ?? null,
    observaciones: row.observaciones ?? null,
    activo: Boolean(row.activo),
    operaciones: Number(row.operaciones ?? 0),
    createdAt: String(row.created_at),
  };
}

function normalizeInput(input: VehicleInput) {
  const anio = input.anio === null || input.anio === undefined || String(input.anio).trim() === '' ? null : Number(input.anio);
  if (anio !== null && (!Number.isInteger(anio) || anio < 1950 || anio > 2100)) {
    throw new AppError('El año del vehículo debe estar entre 1950 y 2100.');
  }

  return {
    placa: requiredPlate(input.placa),
    marca: limitedText(input.marca, 'La marca', 80),
    linea: limitedText(input.linea, 'La línea', 100),
    modelo: limitedText(input.modelo, 'El modelo', 20),
    anio,
    vin: optionalVin(input.vin),
    clase: limitedText(input.clase, 'La clase', 60),
    servicio: limitedText(input.servicio, 'El servicio', 60),
    observaciones: limitedText(input.observaciones, 'Las observaciones', 4000),
  };
}

export async function listVehicles(params: {
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<Vehiculo>> {
  const pool = getPool();
  const page = Math.max(1, Math.trunc(Number(params.page) || 1));
  const pageSize = Math.min(200, Math.max(5, Math.trunc(Number(params.pageSize) || 20)));

  const conditions: string[] = [];
  const values: unknown[] = [];
  const search = cleanText(params.search, 60);

  if (search) {
    conditions.push('(v.placa LIKE ? OR v.marca LIKE ? OR v.linea LIKE ? OR v.vin LIKE ?)');
    const like = `%${search}%`;
    values.push(like, like, like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [countRows] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM vehiculos v ${where}`, values);
  const total = Number(countRows[0]?.total ?? 0);
  const offset = (page - 1) * pageSize;

  const [rows] = await pool.query<RowDataPacket[]>(
    `${VEHICLE_SELECT} ${where} ORDER BY v.placa ASC LIMIT ${pageSize} OFFSET ${offset}`,
    values,
  );

  return { items: rows.map(mapVehicle), total, page, pageSize };
}

export async function getVehicle(id: number): Promise<Vehiculo> {
  const [rows] = await getPool().query<RowDataPacket[]>(`${VEHICLE_SELECT} WHERE v.id = ? LIMIT 1`, [requiredId(id, 'El vehículo')]);
  if (!rows[0]) throw new AppError('El vehículo no existe.');
  return mapVehicle(rows[0]);
}

export async function createVehicle(input: VehicleInput): Promise<Vehiculo> {
  const data = normalizeInput(input);

  try {
    const [result] = await getPool().execute<ResultSetHeader>(
      `INSERT INTO vehiculos (placa, marca, linea, modelo, anio, vin, clase, servicio, observaciones)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [data.placa, data.marca, data.linea, data.modelo, data.anio, data.vin, data.clase, data.servicio, data.observaciones],
    );
    return getVehicle(Number(result.insertId));
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError(`Ya existe un vehículo con la placa ${data.placa}.`);
    }
    throw error;
  }
}

export async function updateVehicle(id: number, input: VehicleInput): Promise<void> {
  const vehicleId = requiredId(id, 'El vehículo');
  const data = normalizeInput(input);

  try {
    await getPool().query(
      `UPDATE vehiculos
          SET placa = ?, marca = ?, linea = ?, modelo = ?, anio = ?,
              vin = ?, clase = ?, servicio = ?, observaciones = ?
        WHERE id = ?`,
      [data.placa, data.marca, data.linea, data.modelo, data.anio, data.vin, data.clase, data.servicio, data.observaciones, vehicleId],
    );
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError(`Ya existe un vehículo con la placa ${data.placa}.`);
    }
    throw error;
  }
}

import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { BrowserWindow, dialog } from 'electron';
import type { OpenDialogOptions } from 'electron';
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import * as XLSX from 'xlsx';

import { getPool } from '../db/connection';
import { AppError } from '../lib/errors';
import { isFuture, parseDateValue } from '../lib/dates';
import { parseMoney } from '../lib/money';
import { cleanText } from '../lib/validate';
import type {
  ImportExecuteInput,
  ImportHistoryItem,
  ImportIssue,
  ImportPreviewResult,
  ImportPreviewRow,
  ImportResult,
  ImportRowStatus,
} from '../../shared/types';

/* ------------------------------- Encabezados ------------------------------- */

function normalize(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

const HEADER_ALIASES: Record<string, string> = {
  ID: 'id',
  RECIBO: 'recibo',
  FECHA: 'fecha',
  PLACAS: 'placa',
  PLACA: 'placa',
  TRAMITE: 'tramite',
  'CLIENTE VENDEDOR': 'cliente',
  'TELEFONO VENDEDOR': 'telefonoVendedor',
  COMPRADOR: 'comprador',
  'CEDULA COMPRADOR': 'cedulaComprador',
  'TELEFONO COMPRADOR': 'telefonoComprador',
  TRANSITO: 'transito',
  'ENVIO COBRADO': 'envioCobrado',
  'OTROS COBRADOS': 'otrosCobrados',
  DPTAL: 'departamental',
  MPAL: 'municipal',
  LEVANTE: 'levante',
  TRASPASO: 'traspaso',
  RETENCION: 'retencion',
  'SERVICIO HONORARIO': 'servicio',
  'ENVIO PAGADO': 'envioPagado',
  'IMPRONTAS PAGADAS': 'improntasPagadas',
  'GESTOR PAGADO': 'gestorPagado',
  DEVOLUCION: 'devolucion',
  'IMPUESTOS PAGOS': 'impuestosPagos',
  OBSERVACIONES: 'observaciones',
  'TOTAL INGRESOS': 'totalIngresos',
  'TOTAL EGRESOS': 'totalEgresos',
  UTILIDAD: 'utilidad',
};

const REQUIRED_HEADERS = ['fecha', 'placa', 'tramite', 'cliente', 'totalIngresos'] as const;

const FRIENDLY_HEADERS: Record<string, string> = {
  fecha: 'FECHA',
  placa: 'PLACAS',
  tramite: 'TRÁMITE',
  cliente: 'CLIENTE / VENDEDOR',
  totalIngresos: 'TOTAL INGRESOS',
};

const COBRO_COLUMNS: Array<{ field: string; concepto: string }> = [
  { field: 'departamental', concepto: 'Departamental' },
  { field: 'municipal', concepto: 'Municipal' },
  { field: 'traspaso', concepto: 'Traspaso' },
  { field: 'levante', concepto: 'Levante' },
  { field: 'retencion', concepto: 'Retención' },
  { field: 'servicio', concepto: 'Servicio' },
  { field: 'envioCobrado', concepto: 'Envío' },
  { field: 'otrosCobrados', concepto: 'Otros' },
];

const EGRESO_COLUMNS: Array<{ field: string; concepto: string }> = [
  { field: 'impuestosPagos', concepto: 'IMPUESTOS_PAGOS' },
  { field: 'improntasPagadas', concepto: 'IMPRONTAS' },
  { field: 'gestorPagado', concepto: 'GESTOR' },
  { field: 'envioPagado', concepto: 'ENVIO' },
  { field: 'devolucion', concepto: 'DEVOLUCION' },
];

/* ------------------------------- Sesiones ---------------------------------- */

interface PreviewSession {
  id: string;
  fileName: string;
  fileHash: string;
  sheetName: string;
  rows: ImportPreviewRow[];
  createdAt: number;
}

const sessions = new Map<string, PreviewSession>();
const SESSION_TTL = 2 * 60 * 60 * 1000;

function cleanupSessions(): void {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL) sessions.delete(id);
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/* ------------------------------- Parsers ----------------------------------- */

function normalizeId(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  const text = String(value).trim().replace(/^'+/, '').replace(/\.0+$/, '');
  return text || null;
}

function normalizePlate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9]/g, '');
  return text || null;
}

function fallbackKey(fecha: string, placa: string, recibo: string | null): string {
  return `${fecha}|${placa}|${(recibo ?? '').toUpperCase().trim()}`;
}

const PAYMENT_METHOD_RECEIPTS = /^(TRANS|TRASN|TRAS|EFEC|EFECTIVO|NEQUI|DAVIPLATA)$/i;

function parseRow(raw: unknown[], rowNumber: number, map: Map<string, number>): ImportPreviewRow {
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];

  const get = (field: string): unknown => {
    const index = map.get(field);
    if (index === undefined) return null;
    return raw[index] ?? null;
  };

  const idOrigen = normalizeId(get('id'));
  const recibo = cleanText(get('recibo'), 80);
  const tramite = cleanText(get('tramite'), 255);
  const cliente = cleanText(get('cliente'), 200);
  const comprador = cleanText(get('comprador'), 200);
  const cedulaComprador = cleanText(get('cedulaComprador'), 50);
  const telefonoComprador = cleanText(get('telefonoComprador'), 50);
  const telefonoVendedor = cleanText(get('telefonoVendedor'), 50);
  const transito = cleanText(get('transito'), 150);
  const observaciones = cleanText(get('observaciones'), 2000);
  const placa = normalizePlate(get('placa'));

  const date = parseDateValue(get('fecha'));
  if (date.error) {
    errors.push({ code: 'FECHA_INVALIDA', message: date.error });
  } else if (!date.iso) {
    warnings.push({ code: 'SIN_FECHA', message: 'La fila no tiene fecha.' });
  } else {
    if (date.outOfRange) {
      warnings.push({ code: 'FECHA_FUERA_RANGO', message: `La fecha ${date.iso} está fuera del rango esperado.` });
    }
    if (Number(date.iso.slice(0, 4)) < 2015) {
      warnings.push({ code: 'FECHA_ANTIGUA', message: `La fecha ${date.iso} es anterior a 2015; puede ser un error de digitación.` });
    }
    if (isFuture(date.iso)) {
      warnings.push({ code: 'FECHA_FUTURA', message: `La fecha ${date.iso} es futura; puede ser un error de digitación.` });
    }
  }

  if (!placa) {
    warnings.push({ code: 'SIN_PLACA', message: 'La fila no tiene placa.' });
  } else if (placa.length < 5 || placa.length > 7) {
    warnings.push({ code: 'PLACA_RARA', message: `La placa "${placa}" no tiene una longitud habitual.` });
  }

  if (!cliente) warnings.push({ code: 'SIN_CLIENTE', message: 'La fila no tiene cliente/vendedor.' });
  if (!tramite) warnings.push({ code: 'SIN_TRAMITE', message: 'La fila no tiene trámite.' });
  if (recibo && PAYMENT_METHOD_RECEIPTS.test(recibo)) {
    warnings.push({ code: 'RECIBO_MEDIO_PAGO', message: `El recibo "${recibo}" parece un medio de pago.` });
  }

  const cobros: Array<{ concepto: string; valor: number }> = [];
  for (const column of COBRO_COLUMNS) {
    const parsed = parseMoney(get(column.field));
    if (parsed.error) {
      errors.push({ code: 'COBRO_INVALIDO', message: `${column.concepto}: ${parsed.error}` });
    } else if (parsed.value !== null) {
      if (parsed.value < 0) {
        errors.push({ code: 'COBRO_NEGATIVO', message: `${column.concepto} no puede ser negativo.` });
      } else if (parsed.value > 0) {
        cobros.push({ concepto: column.concepto, valor: parsed.value });
      }
    }
  }

  const egresos: Array<{ concepto: string; valor: number }> = [];
  for (const column of EGRESO_COLUMNS) {
    const parsed = parseMoney(get(column.field));
    if (parsed.error) {
      errors.push({ code: 'EGRESO_INVALIDO', message: `${column.concepto}: ${parsed.error}` });
    } else if (parsed.value !== null) {
      if (parsed.value < 0) {
        errors.push({ code: 'EGRESO_NEGATIVO', message: `${column.concepto} no puede ser negativo.` });
      } else if (parsed.value > 0) {
        egresos.push({ concepto: column.concepto, valor: parsed.value });
      }
    }
  }

  const computedIncome = cobros.reduce((total, item) => total + item.valor, 0);
  const computedExpense = egresos.reduce((total, item) => total + item.valor, 0);

  const declaredIncome = parseMoney(get('totalIngresos'));
  const declaredExpense = parseMoney(get('totalEgresos'));
  if (declaredIncome.error) errors.push({ code: 'TOTAL_INGRESOS_INVALIDO', message: declaredIncome.error });
  if (declaredExpense.error) errors.push({ code: 'TOTAL_EGRESOS_INVALIDO', message: declaredExpense.error });

  const totalIngresos = Math.round((declaredIncome.value ?? computedIncome) * 100) / 100;
  const totalEgresos = Math.round((declaredExpense.value ?? computedExpense) * 100) / 100;

  if (declaredIncome.value !== null && cobros.length > 0 && Math.abs(declaredIncome.value - computedIncome) > 0.5) {
    warnings.push({
      code: 'INGRESOS_NO_COINCIDEN',
      message: `Los conceptos suman ${computedIncome.toLocaleString('es-CO')} y el total dice ${declaredIncome.value.toLocaleString('es-CO')}.`,
    });
  }
  if (declaredExpense.value !== null && egresos.length > 0 && Math.abs(declaredExpense.value - computedExpense) > 0.5) {
    warnings.push({
      code: 'EGRESOS_NO_COINCIDEN',
      message: `Los conceptos suman ${computedExpense.toLocaleString('es-CO')} y el total dice ${declaredExpense.value.toLocaleString('es-CO')}.`,
    });
  }

  // Si el archivo solo trae totales y no el detalle, se conserva el total en
  // "Otros" para no perder dinero. La advertencia queda visible en la fila.
  if (cobros.length === 0 && totalIngresos > 0) {
    cobros.push({ concepto: 'Otros', valor: totalIngresos });
    warnings.push({ code: 'SIN_DETALLE_INGRESOS', message: 'No hay conceptos de ingreso; el total se guarda en Otros.' });
  }
  if (egresos.length === 0 && totalEgresos > 0) {
    egresos.push({ concepto: 'OTROS', valor: totalEgresos });
    warnings.push({ code: 'SIN_DETALLE_EGRESOS', message: 'No hay conceptos de egreso; el total se guarda en OTROS.' });
  }

  const anulado = /ANULAD/i.test(observaciones ?? '');

  // Filas que solo traen el ID (huecos de numeración del Excel) no deben
  // convertirse en operaciones vacías: se marcan como error y se omiten.
  if (
    !date.iso &&
    !placa &&
    !cliente &&
    !tramite &&
    !recibo &&
    !observaciones &&
    totalIngresos === 0 &&
    totalEgresos === 0
  ) {
    errors.push({ code: 'FILA_VACIA', message: 'La fila no tiene fecha, vehículo, cliente, trámite ni dinero.' });
  }

  const status: ImportRowStatus = errors.length > 0 ? 'ERROR' : warnings.length > 0 ? 'WARNING' : 'VALID';

  return {
    rowNumber,
    status,
    idOrigen,
    recibo,
    fecha: date.iso,
    placa,
    tramite,
    cliente,
    observaciones,
    comprador,
    cedulaComprador,
    telefonoComprador,
    transito,
    telefonoVendedor,
    totalIngresos,
    totalEgresos,
    utilidad: Math.round((totalIngresos - totalEgresos) * 100) / 100,
    cobros,
    egresos,
    anulado,
    duplicada: false,
    issues: [...errors, ...warnings],
  };
}

/* --------------------------- Duplicados existentes ------------------------- */

interface ExistingIndex {
  byIdOrigen: Set<string>;
  byObservationId: Set<string>;
  byFallback: Set<string>;
  clients: Map<string, number>;
  vehicles: Map<string, number>;
  organisms: Map<string, number>;
}

async function loadExisting(connection: Pool | PoolConnection): Promise<ExistingIndex> {
  const [operations] = await connection.query<RowDataPacket[]>(
    `SELECT id, id_origen, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, vehiculo_id, recibo, observaciones
       FROM operaciones`,
  );
  const [vehicles] = await connection.query<RowDataPacket[]>('SELECT id, placa FROM vehiculos');
  const [clients] = await connection.query<RowDataPacket[]>('SELECT id, nombre FROM clientes');
  const [organisms] = await connection.query<RowDataPacket[]>('SELECT id, nombre FROM organismos_transito');

  const plateById = new Map<number, string>();
  const vehicleMap = new Map<string, number>();
  for (const row of vehicles) {
    const plate = normalizePlate(row.placa);
    if (!plate) continue;
    plateById.set(Number(row.id), plate);
    vehicleMap.set(plate, Number(row.id));
  }

  const clientMap = new Map<string, number>();
  for (const row of clients) clientMap.set(normalize(row.nombre), Number(row.id));

  const organismMap = new Map<string, number>();
  for (const row of organisms) organismMap.set(normalize(row.nombre), Number(row.id));

  const byIdOrigen = new Set<string>();
  const byObservationId = new Set<string>();
  const byFallback = new Set<string>();

  for (const row of operations) {
    if (row.id_origen) byIdOrigen.add(String(row.id_origen).trim());

    const match = String(row.observaciones ?? '').match(/ID\s+hist[oó]rico:\s*([^.\s]+)/i);
    if (match?.[1]) byObservationId.add(match[1].trim());

    const plate = row.vehiculo_id ? plateById.get(Number(row.vehiculo_id)) : null;
    if (plate && row.fecha) {
      byFallback.add(fallbackKey(String(row.fecha), plate, row.recibo ?? null));
    }
  }

  return { byIdOrigen, byObservationId, byFallback, clients: clientMap, vehicles: vehicleMap, organisms: organismMap };
}

/* ------------------------------- Preview ----------------------------------- */

export async function previewImport(): Promise<ImportPreviewResult | null> {
  cleanupSessions();

  const parent = BrowserWindow.getFocusedWindow();
  const options: OpenDialogOptions = {
    title: 'Seleccionar el archivo de Excel',
    properties: ['openFile'],
    filters: [{ name: 'Archivos de Excel', extensions: ['xlsx', 'xls', 'xlsm'] }],
  };

  const selection = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);

  const filePath = selection.filePaths[0];
  if (selection.canceled || !filePath) return null;

  return previewFile(filePath);
}

export async function previewFile(filePath: string): Promise<ImportPreviewResult> {
  cleanupSessions();

  const buffer = await readFile(filePath);
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });

  if (!workbook.SheetNames.length) throw new AppError('El archivo no tiene hojas.');

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheetOf(workbook, workbook.SheetNames[0]), {
    header: 1,
    raw: true,
    defval: null,
    blankrows: false,
  });

  if (matrix.length < 2) throw new AppError('El archivo no tiene filas de datos.');

  const headerIndex = findHeaderRow(matrix);
  const headers = (matrix[headerIndex] ?? []).map((cell) => String(cell ?? '').trim());

  const map = new Map<string, number>();
  for (let index = 0; index < headers.length; index++) {
    const field = HEADER_ALIASES[normalize(headers[index])];
    if (field && !map.has(field)) map.set(field, index);
  }

  const missing = REQUIRED_HEADERS.filter((field) => !map.has(field));
  if (missing.length) {
    const expected = missing.map((field) => FRIENDLY_HEADERS[field]).join(', ');
    throw new AppError(
      `El archivo no tiene el formato esperado. Faltan las columnas: ${expected}. ` +
        'Usa el exporte estándar de 28 columnas (ID, RECIBO, FECHA, PLACAS, TRÁMITE...).',
    );
  }

  const rows: ImportPreviewRow[] = [];
  for (let index = headerIndex + 1; index < matrix.length; index++) {
    const raw = matrix[index] ?? [];
    const relevant = [...map.values()].some((column) => raw[column] !== null && String(raw[column]).trim() !== '');
    if (!relevant) continue;
    rows.push(parseRow(raw, index + 1, map));
  }

  if (!rows.length) throw new AppError('El archivo no tiene filas con datos.');

  const existing = await loadExisting(getPool());
  const seenIds = new Set<string>();
  const seenFallback = new Set<string>();

  for (const row of rows) {
    if (row.idOrigen) {
      if (existing.byIdOrigen.has(row.idOrigen) || existing.byObservationId.has(row.idOrigen)) {
        row.duplicada = true;
      }
      if (seenIds.has(row.idOrigen)) row.duplicada = true;
      seenIds.add(row.idOrigen);
      continue;
    }

    if (row.fecha && row.placa) {
      const key = fallbackKey(row.fecha, row.placa, row.recibo);
      if (existing.byFallback.has(key) || seenFallback.has(key)) row.duplicada = true;
      seenFallback.add(key);
    }
  }

  const summary = {
    totalFilas: rows.length,
    validas: rows.filter((row) => row.status === 'VALID' && !row.duplicada).length,
    advertencias: rows.filter((row) => row.status === 'WARNING' && !row.duplicada).length,
    errores: rows.filter((row) => row.status === 'ERROR').length,
    duplicadas: rows.filter((row) => row.duplicada).length,
    conDinero: rows.filter((row) => row.totalIngresos > 0 || row.totalEgresos > 0).length,
    sinFecha: rows.filter((row) => !row.fecha).length,
    ingresos: Math.round(rows.reduce((total, row) => total + (row.duplicada ? 0 : row.totalIngresos), 0) * 100) / 100,
    egresos: Math.round(rows.reduce((total, row) => total + (row.duplicada ? 0 : row.totalEgresos), 0) * 100) / 100,
  };

  const sessionId = randomUUID();
  sessions.set(sessionId, {
    id: sessionId,
    fileName: path.basename(filePath),
    fileHash: sha256(buffer.toString('base64')),
    sheetName: workbook.SheetNames[0],
    rows,
    createdAt: Date.now(),
  });

  return {
    sessionId,
    archivo: path.basename(filePath),
    hoja: workbook.SheetNames[0],
    hojas: workbook.SheetNames,
    encabezados: headers,
    summary,
    filas: rows,
  };
}

function sheetOf(workbook: XLSX.WorkBook, name: string): XLSX.WorkSheet {
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new AppError(`La hoja "${name}" no existe.`);
  return sheet;
}

function findHeaderRow(matrix: unknown[][]): number {
  for (let index = 0; index < Math.min(matrix.length, 30); index++) {
    const nonEmpty = (matrix[index] ?? []).filter((cell) => cell !== null && String(cell).trim() !== '').length;
    if (nonEmpty >= 10) return index;
  }
  return 0;
}

/* ---------------------- Catálogos y coincidencia --------------------------- */

interface ConceptMaps {
  cobros: Map<string, number>;
  egresos: Map<string, number>;
}

interface ProcedureCatalog {
  id: number;
  key: string;
}

const PROCEDURE_ALIASES: Record<string, string[]> = {
  IMPUESTOS: ['IMP', 'IMPUESTO', 'IMPUESTOS', 'MPAL', 'MUNICIPAL', 'DEPARTAMENTAL', 'PAGO DE IMPUESTOS', 'RECIBOS DE IMPUESTOS'],
  TRASPASO: ['TRASPASO', 'TRASASO', 'TRANSFERENCIA'],
  'DUPLICADO DE PLACAS': ['PLACAS', 'DUPLICADO PLACAS', 'DUPLICADO DE PLACAS'],
  COMPARENDOS: ['COMPARENDO', 'COMPARENDOS', 'MULTA', 'MULTAS'],
  LEVANTE: ['LEVANTE', 'LEV'],
  TRASLADO: ['TRASLADO'],
  RADICACION: ['RADICACION', 'RADICAR'],
  REVOCATORIA: ['REVOCATORIA', 'REVOCAR'],
  CANCELACION: ['CANCELACION', 'CANCELAR'],
  REFRENDACION: ['REFRENDACION', 'REFRENDO'],
  SOAT: ['SOAT'],
  'LICENCIA DE CONDUCCION': ['LICENCIA'],
  'HOJA DE VIDA': ['HOJA DE VIDA'],
  OTRO: [],
};

async function loadConcepts(connection: PoolConnection): Promise<ConceptMaps> {
  const [cobros] = await connection.query<RowDataPacket[]>('SELECT id, nombre FROM conceptos_cobro');
  const [egresos] = await connection.query<RowDataPacket[]>('SELECT id, nombre FROM conceptos_egreso');

  return {
    cobros: new Map(cobros.map((row) => [normalize(row.nombre), Number(row.id)])),
    egresos: new Map(egresos.map((row) => [normalize(row.nombre), Number(row.id)])),
  };
}

async function ensureConcept(
  connection: PoolConnection,
  maps: ConceptMaps,
  table: 'conceptos_cobro' | 'conceptos_egreso',
  nombre: string,
): Promise<number> {
  const map = table === 'conceptos_cobro' ? maps.cobros : maps.egresos;
  const key = normalize(nombre);
  const existing = map.get(key);
  if (existing) return existing;

  await connection.query(`INSERT IGNORE INTO ${table} (nombre) VALUES (?)`, [nombre]);
  const [rows] = await connection.query<RowDataPacket[]>(
    `SELECT id FROM ${table} WHERE UPPER(nombre) = UPPER(?) LIMIT 1`,
    [nombre],
  );
  const id = Number(rows[0]?.id);
  if (!id) throw new AppError(`No se pudo crear el concepto "${nombre}".`);
  map.set(key, id);
  return id;
}

async function loadProcedures(connection: PoolConnection): Promise<ProcedureCatalog[]> {
  const [rows] = await connection.query<RowDataPacket[]>('SELECT id, nombre FROM tipos_tramite');
  return rows.map((row) => ({ id: Number(row.id), key: normalize(row.nombre) }));
}

function matchesAlias(raw: string, tokens: string[], alias: string): boolean {
  return alias.length <= 4 ? tokens.includes(alias) : raw.includes(alias);
}

function matchProcedures(raw: string | null, catalog: ProcedureCatalog[]): number[] {
  if (!raw) return [];
  const text = normalize(raw);
  if (!text) return [];
  const tokens = text.split(' ').filter(Boolean);
  const result = new Set<number>();

  for (const procedure of catalog) {
    if (procedure.key === 'OTRO') continue;
    const aliases = [procedure.key, ...(PROCEDURE_ALIASES[procedure.key] ?? [])];
    if (aliases.some((alias) => matchesAlias(text, tokens, alias))) {
      result.add(procedure.id);
    }
  }

  return [...result];
}

/* -------------------------------- Ejecución -------------------------------- */

export async function executeImport(input: ImportExecuteInput): Promise<ImportResult> {
  const session = sessions.get(input.sessionId);
  if (!session) throw new AppError('La previsualización expiró. Vuelve a cargar el archivo.');

  const fechaEstimada = input.fechaEstimada ? input.fechaEstimada : null;
  if (fechaEstimada && !/^\d{4}-\d{2}-\d{2}$/.test(fechaEstimada)) {
    throw new AppError('La fecha estimada no es válida.');
  }

  const connection = await getPool().getConnection();

  try {
    await connection.beginTransaction();

    const existing = await loadExisting(connection);
    const concepts = await loadConcepts(connection);
    const procedures = await loadProcedures(connection);

    const [importResult] = await connection.execute<ResultSetHeader>(
      `INSERT INTO importaciones_excel
        (archivo, hash_archivo, hoja, total_filas, estado)
       VALUES (?, ?, ?, ?, 'PROCESANDO')`,
      [session.fileName, session.fileHash, session.sheetName, session.rows.length],
    );
    const importId = Number(importResult.insertId);

    const counters = {
      importadas: 0,
      duplicadas: 0,
      omitidas: 0,
      errores: 0,
      clientesCreados: 0,
      vehiculosCreados: 0,
      organismosCreados: 0,
      cobrosCreados: 0,
      egresosCreados: 0,
      tramitesVinculados: 0,
      tramitesSinVincular: 0,
    };

    for (const row of session.rows) {
      if (row.status === 'ERROR') {
        counters.errores++;
        continue;
      }
      if (row.duplicada) {
        counters.duplicadas++;
        continue;
      }
      if (row.status === 'WARNING' && !input.incluirAdvertencias) {
        counters.omitidas++;
        continue;
      }

      const fecha = row.fecha ?? fechaEstimada;
      if (!fecha) {
        counters.omitidas++;
        continue;
      }

      if (row.idOrigen) {
        if (existing.byIdOrigen.has(row.idOrigen) || existing.byObservationId.has(row.idOrigen)) {
          counters.duplicadas++;
          continue;
        }
      } else if (row.placa && existing.byFallback.has(fallbackKey(fecha, row.placa, row.recibo))) {
        counters.duplicadas++;
        continue;
      }

      const clienteId = await resolveClient(connection, existing, row, counters);
      const vehiculoId = await resolveVehicle(connection, existing, row, counters);
      const organismoId = await resolveOrganism(connection, existing, row, counters);

      const observationParts = [
        row.observaciones,
        'Importado desde Excel histórico.',
        row.idOrigen ? `ID histórico: ${row.idOrigen}.` : null,
        row.tramite ? `Trámite original: ${row.tramite}.` : null,
        row.transito ? `Tránsito original: ${row.transito}.` : null,
        row.telefonoVendedor ? `Teléfono vendedor: ${row.telefonoVendedor}.` : null,
        row.anulado ? 'Marcada como anulada en el archivo de origen.' : null,
        row.issues.length ? `Observaciones de importación: ${row.issues.map((issue) => issue.message).join(' ')}` : null,
      ].filter(Boolean) as string[];

      const observaciones = observationParts.join(' ').slice(0, 4000);
      const estado = row.anulado ? 'ANULADO' : 'FINALIZADO';
      const conciliado = input.conciliar && !row.anulado ? 1 : 0;
      const estimada = row.fecha ? 0 : 1;
      const temporary = `TMP-${randomUUID().slice(0, 8).toUpperCase()}`;

      const [operationResult] = await connection.execute<ResultSetHeader>(
        `INSERT INTO operaciones
          (numero, fecha, cliente_id, vehiculo_id, organismo_transito_id, recibo, estado, origen,
           observaciones, id_origen, fecha_estimada, cobro_conciliado, anulada, fecha_anulacion)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'EXCEL', ?, ?, ?, ?, ?, ?)`,
        [
          temporary,
          fecha,
          clienteId,
          vehiculoId,
          organismoId,
          row.recibo,
          estado,
          observaciones,
          row.idOrigen,
          estimada,
          conciliado,
          row.anulado ? 1 : 0,
          row.anulado ? `${fecha} 12:00:00` : null,
        ],
      );

      const operationId = Number(operationResult.insertId);
      await connection.query('UPDATE operaciones SET numero = ? WHERE id = ?', [
        `OP-${String(operationId).padStart(6, '0')}`,
        operationId,
      ]);

      for (const cobro of row.cobros) {
        if (cobro.valor <= 0) continue;
        const conceptoId = await ensureConcept(connection, concepts, 'conceptos_cobro', cobro.concepto);
        await connection.query(
          `INSERT INTO operacion_cobros (operacion_id, concepto_cobro_id, valor, observacion)
           VALUES (?, ?, ?, 'Importado desde Excel')`,
          [operationId, conceptoId, cobro.valor],
        );
        counters.cobrosCreados++;
      }

      for (const egreso of row.egresos) {
        if (egreso.valor <= 0) continue;
        const conceptoId = await ensureConcept(connection, concepts, 'conceptos_egreso', egreso.concepto);
        await connection.query(
          `INSERT INTO egresos (operacion_id, concepto_egreso_id, fecha, valor, observacion)
           VALUES (?, ?, ?, ?, 'Importado desde Excel histórico')`,
          [operationId, conceptoId, `${fecha} 12:00:00`, egreso.valor],
        );
        counters.egresosCreados++;
      }

      const matched = matchProcedures(row.tramite, procedures);
      if (matched.length) {
        for (let index = 0; index < matched.length; index++) {
          await connection.query(
            `INSERT IGNORE INTO operacion_tramites
              (operacion_id, tipo_tramite_id, descripcion_historica)
             VALUES (?, ?, ?)`,
            [operationId, matched[index], index === 0 ? (row.tramite ?? '').slice(0, 255) : null],
          );
        }
        counters.tramitesVinculados += matched.length;
      } else if (row.tramite) {
        counters.tramitesSinVincular++;
      }

      if (row.comprador || row.cedulaComprador || row.telefonoComprador) {
        await connection.query(
          `INSERT INTO operacion_compradores (operacion_id, nombre, documento, telefono)
           VALUES (?, ?, ?, ?)`,
          [operationId, row.comprador, row.cedulaComprador, row.telefonoComprador],
        );
      }

      const businessKey = row.idOrigen
        ? `id:${row.idOrigen}`
        : `fb:${fallbackKey(fecha, row.placa ?? '', row.recibo)}|${row.totalIngresos}`;

      await connection.query(
        `INSERT IGNORE INTO importacion_excel_filas
          (importacion_id, operacion_id, fila_excel, hash_origen, estado, observacion, datos_origen)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          importId,
          operationId,
          row.rowNumber,
          sha256(businessKey),
          row.status,
          row.issues.map((issue) => issue.message).join(' | ').slice(0, 500) || null,
          JSON.stringify({
            idOrigen: row.idOrigen,
            recibo: row.recibo,
            fecha,
            placa: row.placa,
            totalIngresos: row.totalIngresos,
            totalEgresos: row.totalEgresos,
          }),
        ],
      );

      if (row.idOrigen) {
        existing.byIdOrigen.add(row.idOrigen);
        existing.byObservationId.add(row.idOrigen);
      }
      if (row.placa) {
        existing.byFallback.add(fallbackKey(fecha, row.placa, row.recibo));
      }

      counters.importadas++;
    }

    await connection.execute(
      `UPDATE importaciones_excel
          SET filas_importadas = ?, filas_duplicadas = ?, filas_omitidas = ?, estado = 'COMPLETADA'
        WHERE id = ?`,
      [counters.importadas, counters.duplicadas, counters.omitidas + counters.errores, importId],
    );

    await connection.commit();
    sessions.delete(session.id);

    return {
      importId,
      totalFilas: session.rows.length,
      ...counters,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

interface Counters {
  clientesCreados: number;
  vehiculosCreados: number;
  organismosCreados: number;
}

async function resolveClient(
  connection: PoolConnection,
  existing: ExistingIndex,
  row: ImportPreviewRow,
  counters: Counters,
): Promise<number | null> {
  if (!row.cliente) return null;

  const key = normalize(row.cliente);
  const found = existing.clients.get(key);
  if (found) return found;

  const [result] = await connection.execute<ResultSetHeader>(
    'INSERT INTO clientes (nombre, ciudad) VALUES (?, ?)',
    [row.cliente, row.transito],
  );
  const id = Number(result.insertId);
  existing.clients.set(key, id);
  counters.clientesCreados++;
  return id;
}

async function resolveVehicle(
  connection: PoolConnection,
  existing: ExistingIndex,
  row: ImportPreviewRow,
  counters: Counters,
): Promise<number | null> {
  if (!row.placa) return null;

  const found = existing.vehicles.get(row.placa);
  if (found) return found;

  try {
    const [result] = await connection.execute<ResultSetHeader>(
      'INSERT INTO vehiculos (placa) VALUES (?)',
      [row.placa],
    );
    const id = Number(result.insertId);
    existing.vehicles.set(row.placa, id);
    counters.vehiculosCreados++;
    return id;
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      const [rows] = await connection.query<RowDataPacket[]>('SELECT id FROM vehiculos WHERE placa = ? LIMIT 1', [
        row.placa,
      ]);
      if (rows[0]) {
        const id = Number(rows[0].id);
        existing.vehicles.set(row.placa, id);
        return id;
      }
    }
    throw error;
  }
}

async function resolveOrganism(
  connection: PoolConnection,
  existing: ExistingIndex,
  row: ImportPreviewRow,
  counters: Counters,
): Promise<number | null> {
  if (!row.transito) return null;

  const key = normalize(row.transito);
  const found = existing.organisms.get(key);
  if (found) return found;

  const [result] = await connection.execute<ResultSetHeader>(
    'INSERT INTO organismos_transito (nombre, ciudad) VALUES (?, ?)',
    [row.transito, row.transito],
  );
  const id = Number(result.insertId);
  existing.organisms.set(key, id);
  counters.organismosCreados++;
  return id;
}

/* -------------------------------- Historial -------------------------------- */

export async function getImportHistory(): Promise<ImportHistoryItem[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT id, archivo, hoja, total_filas, filas_importadas, filas_duplicadas,
            filas_omitidas, estado, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at
       FROM importaciones_excel
      ORDER BY id DESC
      LIMIT 20`,
  );

  return rows.map((row) => ({
    id: Number(row.id),
    archivo: String(row.archivo),
    hoja: String(row.hoja),
    totalFilas: Number(row.total_filas),
    importadas: Number(row.filas_importadas),
    duplicadas: Number(row.filas_duplicadas),
    omitidas: Number(row.filas_omitidas),
    estado: String(row.estado),
    createdAt: String(row.created_at),
  }));
}

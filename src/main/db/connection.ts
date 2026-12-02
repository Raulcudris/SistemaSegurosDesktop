import { app } from 'electron';
import { createConnection, createPool, type Pool, type RowDataPacket } from 'mysql2/promise';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { DbConfig } from '../../shared/types';
import { AppError } from '../lib/errors';
import { NEW_COLUMNS, NEW_INDEXES, SCHEMA_STATEMENTS, SEED_STATEMENTS } from './schema';

export const DEFAULT_CONFIG: DbConfig = {
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: 'root',
  database: 'autogest_pro_db',
};

interface DbState {
  config: DbConfig;
  pool: Pool | null;
  connected: boolean;
  version: string | null;
  error: string | null;
}

const state: DbState = {
  config: { ...DEFAULT_CONFIG },
  pool: null,
  connected: false,
  version: null,
  error: null,
};

let loaded = false;

function configPath(): string {
  return path.join(app.getPath('userData'), 'db.config.json');
}

function loadConfig(): DbConfig {
  if (loaded) return state.config;
  loaded = true;

  const fromEnv: Partial<DbConfig> = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : undefined,
  };

  let fromFile: Partial<DbConfig> = {};
  try {
    const file = configPath();
    if (existsSync(file)) {
      fromFile = JSON.parse(readFileSync(file, 'utf8')) as Partial<DbConfig>;
    }
  } catch {
    fromFile = {};
  }

  state.config = {
    host: fromEnv.host || fromFile.host || DEFAULT_CONFIG.host,
    port: Number(fromEnv.port || fromFile.port || DEFAULT_CONFIG.port),
    user: fromEnv.user || fromFile.user || DEFAULT_CONFIG.user,
    password: fromEnv.password ?? fromFile.password ?? DEFAULT_CONFIG.password,
    database: fromEnv.database || fromFile.database || DEFAULT_CONFIG.database,
  };

  return state.config;
}

export function getConfig(): DbConfig {
  return { ...loadConfig() };
}

function normalizeDbConfig(config: DbConfig): DbConfig {
  const host = String(config.host ?? '').trim();
  const user = String(config.user ?? '').trim();
  const database = String(config.database ?? '').trim();
  const port = Number(config.port);

  if (!host) throw new AppError('El servidor de MySQL es obligatorio.');
  if (host.length > 255) throw new AppError('El servidor no puede superar 255 caracteres.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new AppError('El puerto de MySQL debe estar entre 1 y 65535.');
  }
  if (!user) throw new AppError('El usuario de MySQL es obligatorio.');
  if (user.length > 100) throw new AppError('El usuario no puede superar 100 caracteres.');
  if (!database) throw new AppError('La base de datos es obligatoria.');
  if (database.length > 100) throw new AppError('La base de datos no puede superar 100 caracteres.');
  if (String(config.password ?? '').length > 200) {
    throw new AppError('La contraseña no puede superar 200 caracteres.');
  }

  return {
    host,
    port,
    user,
    password: String(config.password ?? ''),
    database,
  };
}

export function saveConfig(config: DbConfig): void {
  state.config = normalizeDbConfig(config);
  writeFileSync(configPath(), JSON.stringify(state.config, null, 2), 'utf8');
}

function poolOptions(config: DbConfig) {
  return {
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    waitForConnections: true,
    connectionLimit: 10,
    maxIdle: 10,
    idleTimeout: 60_000,
    queueLimit: 0,
    decimalNumbers: true,
    dateStrings: true,
    charset: 'utf8mb4',
    timezone: 'local',
    enableKeepAlive: true,
  };
}

export function friendlyDbError(error: unknown): string {
  const err = error as { code?: string; message?: string };
  switch (err.code) {
    case 'ECONNREFUSED':
      return 'No se pudo conectar a MySQL. Verifica que el servicio esté iniciado y el puerto sea correcto.';
    case 'ER_ACCESS_DENIED_ERROR':
      return 'Usuario o contraseña de MySQL incorrectos.';
    case 'ER_BAD_DB_ERROR':
      return `La base de datos "${state.config.database}" no existe.`;
    case 'ETIMEDOUT':
      return 'La conexión con MySQL agotó el tiempo de espera.';
    default:
      return err.message || 'Error desconocido de base de datos.';
  }
}

export async function testConnection(config: DbConfig): Promise<{ ok: boolean; version: string | null; error: string | null }> {
  let connection: Awaited<ReturnType<typeof createConnection>> | null = null;
  try {
    const normalized = normalizeDbConfig(config);
    connection = await createConnection({
      host: normalized.host,
      port: normalized.port,
      user: normalized.user,
      password: normalized.password,
      database: normalized.database,
      connectTimeout: 8_000,
    });
    const [rows] = await connection.query<RowDataPacket[]>('SELECT VERSION() AS version');
    return { ok: true, version: String(rows[0]?.version ?? ''), error: null };
  } catch (error) {
    return { ok: false, version: null, error: error instanceof AppError ? error.message : friendlyDbError(error) };
  } finally {
    if (connection) await connection.end().catch(() => undefined);
  }
}

export function getPool(): Pool {
  loadConfig();

  if (!state.pool) {
    state.pool = createPool(poolOptions(state.config));
  }

  return state.pool;
}

export async function closePool(): Promise<void> {
  if (state.pool) {
    const pool = state.pool;
    state.pool = null;
    await pool.end().catch(() => undefined);
  }
}

async function columnExists(pool: Pool, table: string, column: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 AS found
       FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
      LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
}

async function indexExists(pool: Pool, table: string, name: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 AS found
       FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?
      LIMIT 1`,
    [table, name],
  );
  return rows.length > 0;
}

async function ensureSchema(pool: Pool): Promise<void> {
  for (const statement of SCHEMA_STATEMENTS) {
    await pool.query(statement);
  }

  for (const item of NEW_COLUMNS) {
    if (!(await columnExists(pool, item.table, item.column))) {
      await pool.query(`ALTER TABLE ${item.table} ADD COLUMN ${item.column} ${item.definition}`);
    }
  }

  for (const item of NEW_INDEXES) {
    if (await indexExists(pool, item.table, item.name)) continue;
    try {
      await pool.query(
        `ALTER TABLE ${item.table} ADD ${item.unique ? 'UNIQUE ' : ''}INDEX ${item.name} (${item.columns})`,
      );
    } catch (error) {
      // Un índice único puede fallar si ya hay datos repetidos; no es bloqueante.
      console.warn(`[db] No se pudo crear el índice ${item.name}:`, (error as Error).message);
    }
  }

  for (const statement of SEED_STATEMENTS) {
    await pool.query(statement);
  }
}

/** Inicializa la conexión y prepara el esquema. No lanza: deja el estado del error. */
export async function initDatabase(): Promise<void> {
  loadConfig();
  state.error = null;

  try {
    const pool = getPool();
    const [rows] = await pool.query<RowDataPacket[]>('SELECT VERSION() AS version');
    state.version = String(rows[0]?.version ?? '');
    await ensureSchema(pool);
    state.connected = true;
  } catch (error) {
    state.connected = false;
    state.version = null;
    state.error = friendlyDbError(error);
    console.error('[db] Error de inicialización:', state.error);
  }
}

export async function reconnect(config?: DbConfig): Promise<{ ok: boolean; error: string | null }> {
  const target = config ?? getConfig();
  const test = await testConnection(target);
  if (!test.ok) {
    state.connected = false;
    state.error = test.error;
    return { ok: false, error: test.error };
  }

  await closePool();
  saveConfig(target);
  state.connected = false;
  state.error = null;
  await initDatabase();
  return { ok: state.connected, error: state.error };
}

export function getDbStatus() {
  const config = getConfig();
  return {
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    connected: state.connected,
    version: state.version,
    error: state.error,
  };
}

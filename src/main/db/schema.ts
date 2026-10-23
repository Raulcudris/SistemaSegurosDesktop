/**
 * Esquema base de la aplicación.
 *
 * Todas las sentencias son idempotentes: se ejecutan en cada arranque y no
 * modifican una base existente. Las columnas nuevas se agregan aparte con
 * `ensureColumn` porque MySQL no soporta `ADD COLUMN IF NOT EXISTS`.
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS clientes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    tipo_persona VARCHAR(20) NULL,
    tipo_documento VARCHAR(20) NULL,
    documento VARCHAR(30) NULL,
    nombre VARCHAR(200) NOT NULL,
    correo VARCHAR(150) NULL,
    direccion VARCHAR(255) NULL,
    ciudad VARCHAR(100) NULL,
    observaciones TEXT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_clientes_nombre (nombre),
    INDEX idx_clientes_documento (documento)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS cliente_telefonos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    cliente_id BIGINT UNSIGNED NOT NULL,
    numero VARCHAR(30) NOT NULL,
    tipo VARCHAR(30) NULL,
    principal TINYINT(1) NOT NULL DEFAULT 0,
    observacion VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_cliente_telefonos_cliente (cliente_id),
    CONSTRAINT fk_cliente_telefonos_cliente FOREIGN KEY (cliente_id)
      REFERENCES clientes (id) ON UPDATE CASCADE ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS vehiculos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    placa VARCHAR(15) NOT NULL,
    marca VARCHAR(80) NULL,
    linea VARCHAR(100) NULL,
    modelo VARCHAR(20) NULL,
    anio SMALLINT UNSIGNED NULL,
    vin VARCHAR(50) NULL,
    numero_motor VARCHAR(50) NULL,
    numero_chasis VARCHAR(50) NULL,
    clase VARCHAR(60) NULL,
    servicio VARCHAR(60) NULL,
    observaciones TEXT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_vehiculos_placa (placa)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS organismos_transito (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(150) NOT NULL,
    ciudad VARCHAR(100) NULL,
    departamento VARCHAR(100) NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_organismos_nombre (nombre)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS tipos_tramite (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(120) NOT NULL,
    descripcion TEXT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_tipos_tramite_nombre (nombre)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS conceptos_cobro (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(100) NOT NULL,
    descripcion VARCHAR(255) NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_conceptos_cobro_nombre (nombre)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS conceptos_egreso (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(100) NOT NULL,
    descripcion VARCHAR(255) NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_conceptos_egreso_nombre (nombre)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS medios_pago (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(60) NOT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_medios_pago_nombre (nombre)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS operaciones (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    numero VARCHAR(30) NOT NULL,
    fecha DATE NOT NULL,
    cliente_id BIGINT UNSIGNED NULL,
    vehiculo_id BIGINT UNSIGNED NULL,
    organismo_transito_id BIGINT UNSIGNED NULL,
    responsable_id BIGINT UNSIGNED NULL,
    recibo VARCHAR(80) NULL,
    estado VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE',
    origen VARCHAR(30) NOT NULL DEFAULT 'SISTEMA',
    observaciones TEXT NULL,
    id_origen VARCHAR(100) NULL,
    fecha_estimada TINYINT(1) NOT NULL DEFAULT 0,
    cobro_conciliado TINYINT(1) NOT NULL DEFAULT 0,
    total_historico DECIMAL(15,2) NULL,
    anulada TINYINT(1) NOT NULL DEFAULT 0,
    fecha_anulacion DATETIME NULL,
    motivo_anulacion TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_operaciones_numero (numero),
    INDEX idx_operaciones_fecha (fecha),
    INDEX idx_operaciones_cliente (cliente_id),
    INDEX idx_operaciones_vehiculo (vehiculo_id),
    INDEX idx_operaciones_estado (estado),
    INDEX idx_operaciones_origen (origen),
    CONSTRAINT fk_operaciones_cliente FOREIGN KEY (cliente_id)
      REFERENCES clientes (id) ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_operaciones_vehiculo FOREIGN KEY (vehiculo_id)
      REFERENCES vehiculos (id) ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_operaciones_organismo FOREIGN KEY (organismo_transito_id)
      REFERENCES organismos_transito (id) ON UPDATE CASCADE ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS operacion_cobros (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    operacion_id BIGINT UNSIGNED NOT NULL,
    concepto_cobro_id BIGINT UNSIGNED NOT NULL,
    valor DECIMAL(15,2) NOT NULL DEFAULT 0,
    observacion VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_operacion_concepto_cobro (operacion_id, concepto_cobro_id),
    INDEX idx_operacion_cobros_operacion (operacion_id),
    CONSTRAINT fk_cobros_operacion FOREIGN KEY (operacion_id)
      REFERENCES operaciones (id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_cobros_concepto FOREIGN KEY (concepto_cobro_id)
      REFERENCES conceptos_cobro (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT chk_operacion_cobros_valor CHECK (valor >= 0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS operacion_tramites (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    operacion_id BIGINT UNSIGNED NOT NULL,
    tipo_tramite_id BIGINT UNSIGNED NOT NULL,
    descripcion_historica VARCHAR(255) NULL,
    observaciones TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_operacion_tipo_tramite (operacion_id, tipo_tramite_id),
    CONSTRAINT fk_opt_operacion FOREIGN KEY (operacion_id)
      REFERENCES operaciones (id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_opt_tramite FOREIGN KEY (tipo_tramite_id)
      REFERENCES tipos_tramite (id) ON UPDATE CASCADE ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS operacion_compradores (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    operacion_id BIGINT UNSIGNED NOT NULL,
    nombre VARCHAR(200) NULL,
    documento VARCHAR(50) NULL,
    telefono VARCHAR(50) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_operacion_comprador_operacion (operacion_id),
    CONSTRAINT fk_comprador_operacion FOREIGN KEY (operacion_id)
      REFERENCES operaciones (id) ON UPDATE CASCADE ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS pagos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    operacion_id BIGINT UNSIGNED NOT NULL,
    medio_pago_id BIGINT UNSIGNED NOT NULL,
    fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valor DECIMAL(15,2) NOT NULL,
    referencia VARCHAR(120) NULL,
    observacion TEXT NULL,
    anulado TINYINT(1) NOT NULL DEFAULT 0,
    fecha_anulacion DATETIME NULL,
    motivo_anulacion TEXT NULL,
    usuario_id BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_pagos_operacion (operacion_id),
    INDEX idx_pagos_fecha (fecha),
    CONSTRAINT fk_pagos_operacion FOREIGN KEY (operacion_id)
      REFERENCES operaciones (id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_pagos_medio FOREIGN KEY (medio_pago_id)
      REFERENCES medios_pago (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT chk_pagos_valor CHECK (valor > 0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS egresos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    operacion_id BIGINT UNSIGNED NULL,
    concepto_egreso_id BIGINT UNSIGNED NOT NULL,
    medio_pago_id BIGINT UNSIGNED NULL,
    fecha DATETIME NOT NULL,
    valor DECIMAL(15,2) NOT NULL,
    beneficiario VARCHAR(200) NULL,
    referencia VARCHAR(120) NULL,
    observacion TEXT NULL,
    anulado TINYINT(1) NOT NULL DEFAULT 0,
    fecha_anulacion DATETIME NULL,
    motivo_anulacion TEXT NULL,
    usuario_id BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_egresos_operacion (operacion_id),
    INDEX idx_egresos_concepto (concepto_egreso_id),
    INDEX idx_egresos_fecha (fecha),
    CONSTRAINT fk_egresos_operacion FOREIGN KEY (operacion_id)
      REFERENCES operaciones (id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_egresos_concepto FOREIGN KEY (concepto_egreso_id)
      REFERENCES conceptos_egreso (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT chk_egresos_valor CHECK (valor > 0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS importaciones_excel (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    archivo VARCHAR(255) NOT NULL,
    hash_archivo CHAR(64) NOT NULL,
    hoja VARCHAR(255) NOT NULL,
    total_filas INT UNSIGNED NOT NULL DEFAULT 0,
    filas_importadas INT UNSIGNED NOT NULL DEFAULT 0,
    filas_duplicadas INT UNSIGNED NOT NULL DEFAULT 0,
    filas_omitidas INT UNSIGNED NOT NULL DEFAULT 0,
    estado VARCHAR(30) NOT NULL DEFAULT 'PROCESANDO',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_importaciones_hash (hash_archivo),
    INDEX idx_importaciones_estado (estado)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS importacion_excel_filas (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    importacion_id BIGINT UNSIGNED NOT NULL,
    operacion_id BIGINT UNSIGNED NULL,
    fila_excel INT UNSIGNED NOT NULL,
    hash_origen CHAR(64) NOT NULL,
    estado VARCHAR(30) NOT NULL,
    observacion VARCHAR(500) NULL,
    datos_origen JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_importacion_filas_hash (hash_origen),
    INDEX idx_importacion_filas_importacion (importacion_id),
    INDEX idx_importacion_filas_operacion (operacion_id),
    CONSTRAINT fk_filas_importacion FOREIGN KEY (importacion_id)
      REFERENCES importaciones_excel (id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_filas_operacion FOREIGN KEY (operacion_id)
      REFERENCES operaciones (id) ON UPDATE CASCADE ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS vencimientos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    cliente_id BIGINT UNSIGNED NOT NULL,
    vehiculo_id BIGINT UNSIGNED NULL,
    tipo_servicio VARCHAR(60) NOT NULL,
    descripcion VARCHAR(200) NULL,
    fecha_vencimiento DATE NOT NULL,
    dias_aviso SMALLINT UNSIGNED NOT NULL DEFAULT 30,
    estado VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    telefono VARCHAR(30) NULL,
    notas TEXT NULL,
    motivo_descarte VARCHAR(300) NULL,
    ultimo_contacto DATETIME NULL,
    fecha_renovacion DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_vencimientos_servicio (cliente_id, vehiculo_id, tipo_servicio, fecha_vencimiento),
    INDEX idx_vencimientos_fecha (fecha_vencimiento),
    INDEX idx_vencimientos_estado (estado),
    INDEX idx_vencimientos_cliente (cliente_id),
    INDEX idx_vencimientos_vehiculo (vehiculo_id),
    CONSTRAINT fk_vencimientos_cliente FOREIGN KEY (cliente_id)
      REFERENCES clientes (id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_vencimientos_vehiculo FOREIGN KEY (vehiculo_id)
      REFERENCES vehiculos (id) ON UPDATE CASCADE ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS usuarios (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(150) NOT NULL,
    usuario VARCHAR(80) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    rol VARCHAR(30) NOT NULL DEFAULT 'OPERADOR',
    activo TINYINT(1) NOT NULL DEFAULT 1,
    ultimo_acceso DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_usuarios_usuario (usuario)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS configuracion (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    clave VARCHAR(100) NOT NULL,
    valor TEXT NULL,
    descripcion VARCHAR(255) NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_configuracion_clave (clave)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

export const SEED_STATEMENTS: string[] = [
  `INSERT IGNORE INTO tipos_tramite (nombre) VALUES
    ('SOAT'), ('TRASPASO'), ('IMPUESTOS'), ('LEVANTE'), ('TRASLADO'),
    ('RADICACION'), ('REVOCATORIA'), ('COMPARENDOS'), ('DUPLICADO DE PLACAS'),
    ('REFRENDACION'), ('CANCELACION'), ('LICENCIA DE CONDUCCION'),
    ('HOJA DE VIDA'), ('OTRO')`,

  `INSERT IGNORE INTO medios_pago (nombre) VALUES
    ('Efectivo'), ('Transferencia'), ('Nequi'), ('Consignación'), ('Otro')`,

  `INSERT IGNORE INTO conceptos_cobro (nombre) VALUES
    ('Departamental'), ('Municipal'), ('Traspaso'), ('Levante'),
    ('Retención'), ('Servicio'), ('Envío'), ('Otros')`,

  `INSERT IGNORE INTO conceptos_egreso (nombre) VALUES
    ('IMPUESTOS_PAGOS'), ('IMPRONTAS'), ('GESTOR'), ('ENVIO'), ('DEVOLUCION'), ('OTROS')`,
];

export const NEW_COLUMNS: Array<{ table: string; column: string; definition: string }> = [
  { table: 'operaciones', column: 'id_origen', definition: 'VARCHAR(100) NULL' },
  { table: 'operaciones', column: 'fecha_estimada', definition: 'TINYINT(1) NOT NULL DEFAULT 0' },
  { table: 'operaciones', column: 'cobro_conciliado', definition: 'TINYINT(1) NOT NULL DEFAULT 0' },
  { table: 'egresos', column: 'beneficiario', definition: 'VARCHAR(200) NULL' },
  { table: 'egresos', column: 'referencia', definition: 'VARCHAR(120) NULL' },
];

export const NEW_INDEXES: Array<{ table: string; name: string; columns: string; unique?: boolean }> = [
  { table: 'operaciones', name: 'idx_operaciones_fecha', columns: 'fecha' },
  { table: 'operaciones', name: 'idx_operaciones_cliente', columns: 'cliente_id' },
  { table: 'operaciones', name: 'idx_operaciones_vehiculo', columns: 'vehiculo_id' },
  { table: 'operaciones', name: 'idx_operaciones_estado', columns: 'estado' },
  { table: 'operaciones', name: 'idx_operaciones_origen', columns: 'origen' },
  { table: 'operaciones', name: 'uq_operaciones_id_origen', columns: 'id_origen', unique: true },
  { table: 'pagos', name: 'idx_pagos_fecha', columns: 'fecha' },
  { table: 'egresos', name: 'idx_egresos_fecha', columns: 'fecha' },
];

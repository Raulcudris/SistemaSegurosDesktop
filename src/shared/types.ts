/* Tipos compartidos entre el proceso principal, el preload y la interfaz. */

export type EstadoOperacion =
  | 'BORRADOR'
  | 'PENDIENTE'
  | 'EN_PROCESO'
  | 'FINALIZADO'
  | 'ANULADO';

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DateRange {
  desde?: string | null;
  hasta?: string | null;
}

export interface CatalogoItem {
  id: number;
  nombre: string;
  activo: boolean;
}

export interface Cliente {
  id: number;
  nombre: string;
  documento: string | null;
  tipoDocumento: string | null;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  observaciones: string | null;
  activo: boolean;
  operaciones: number;
  createdAt: string;
}

export interface Vehiculo {
  id: number;
  placa: string;
  marca: string | null;
  linea: string | null;
  modelo: string | null;
  anio: number | null;
  vin: string | null;
  clase: string | null;
  servicio: string | null;
  observaciones: string | null;
  activo: boolean;
  operaciones: number;
  createdAt: string;
}

export interface OperacionListItem {
  id: number;
  numero: string;
  fecha: string;
  clienteId: number | null;
  clienteNombre: string | null;
  vehiculoId: number | null;
  placa: string | null;
  organismoId: number | null;
  organismoNombre: string | null;
  recibo: string | null;
  estado: EstadoOperacion;
  origen: string;
  anulada: boolean;
  fechaEstimada: boolean;
  cobroConciliado: boolean;
  totalCobros: number;
  totalPagos: number;
  totalEgresos: number;
  saldo: number;
  tramites: string;
}

export interface TramiteOperacion {
  id: number;
  tipoTramiteId: number;
  nombre: string;
  descripcionHistorica: string | null;
  observaciones: string | null;
}

export interface Cobro {
  id: number;
  conceptoId: number;
  concepto: string;
  valor: number;
  observacion: string | null;
}

export interface Pago {
  id: number;
  operacionId: number;
  operacionNumero: string;
  clienteNombre: string | null;
  placa: string | null;
  fecha: string;
  medioPagoId: number;
  medioPago: string;
  valor: number;
  referencia: string | null;
  observacion: string | null;
  anulado: boolean;
  fechaAnulacion: string | null;
  motivoAnulacion: string | null;
}

export interface Egreso {
  id: number;
  operacionId: number | null;
  operacionNumero: string | null;
  clienteNombre: string | null;
  placa: string | null;
  conceptoId: number;
  concepto: string;
  fecha: string;
  valor: number;
  beneficiario: string | null;
  referencia: string | null;
  observacion: string | null;
  anulado: boolean;
}

export interface Comprador {
  id: number;
  nombre: string | null;
  documento: string | null;
  telefono: string | null;
}

export interface OperacionDetalle extends OperacionListItem {
  observaciones: string | null;
  motivoAnulacion: string | null;
  createdAt: string;
  updatedAt: string;
  tramitesLista: TramiteOperacion[];
  cobros: Cobro[];
  pagos: Pago[];
  egresos: Egreso[];
  comprador: Comprador | null;
}

export interface DashboardKpi {
  operaciones: number;
  ingresos: number;
  egresos: number;
  utilidad: number;
  recaudado: number;
}

export interface MonthPoint {
  mes: string;
  ingresos: number;
  egresos: number;
  utilidad: number;
}

export interface ConceptTotal {
  nombre: string;
  valor: number;
  operaciones: number;
}

export interface ClientTotal {
  cliente: string;
  operaciones: number;
  ingresos: number;
  saldo: number;
}

/* --------------------------- Alertas de vencimiento ------------------------- */

export type VencimientoEstado = 'PENDIENTE' | 'CONTACTADO' | 'RENOVADO' | 'DESCARTADO';

export type VencimientoVista =
  | 'ACTIVOS'
  | 'VENCIDOS'
  | 'HOY'
  | 'PROXIMOS7'
  | 'PROXIMOS30'
  | 'CONTACTADOS'
  | 'RENOVADOS'
  | 'DESCARTADOS'
  | 'TODOS';

export interface Vencimiento {
  id: number;
  clienteId: number;
  clienteNombre: string;
  clienteDocumento: string | null;
  vehiculoId: number | null;
  placa: string | null;
  marca: string | null;
  tipoServicio: string;
  descripcion: string | null;
  fechaVencimiento: string;
  diasAviso: number;
  estado: VencimientoEstado;
  telefono: string | null;
  telefonoCliente: string | null;
  telefonoAlterno: string | null;
  notas: string | null;
  motivoDescarte: string | null;
  ultimoContacto: string | null;
  fechaRenovacion: string | null;
  diasRestantes: number;
  createdAt: string;
  updatedAt: string;
}

export interface VencimientoInput {
  clienteId: number;
  vehiculoId: number | null;
  tipoServicio: string;
  descripcion: string | null;
  fechaVencimiento: string;
  diasAviso: number;
  telefono: string | null;
  notas: string | null;
}

export interface VencimientoListParams {
  search?: string;
  vista?: VencimientoVista;
  page?: number;
  pageSize?: number;
}

export interface AlertasResumen {
  activos: number;
  vencidos: number;
  hoy: number;
  proximos7: number;
  proximos30: number;
  contactados: number;
  renovados: number;
  renovadosMes: number;
  descartados: number;
  criticos: number;
  total: number;
}

export interface RenovarVencimientoInput {
  proximaFecha: string | null;
  notas: string | null;
}

export interface RenovarVencimientoResult {
  proximoId: number | null;
}

export interface DashboardVencimientos {
  resumen: AlertasResumen;
  proximos: Vencimiento[];
}

export interface DashboardAlert {
  tipo: 'DANGER' | 'WARNING' | 'INFO';
  titulo: string;
  detalle: string;
  accion?: 'MANTENIMIENTO' | 'ALERTAS';
}

export interface DashboardData {
  kpiMes: DashboardKpi;
  kpiMesAnterior: DashboardKpi;
  kpiHistorico: DashboardKpi;
  cartera: { pendiente: number; operaciones: number; conciliado: number };
  serie: MonthPoint[];
  topConceptos: ConceptTotal[];
  ultimasOperaciones: OperacionListItem[];
  ultimosPagos: Pago[];
  vencimientos: DashboardVencimientos;
  alertas: DashboardAlert[];
}

export interface ReportSummary {
  desde: string;
  hasta: string;
  operaciones: number;
  ingresos: number;
  egresos: number;
  utilidad: number;
  recaudado: number;
  ticketPromedio: number;
  margen: number;
  egresosIncompletos: boolean;
}

export interface AppInfo {
  version: string;
  electron: string;
  db: {
    host: string;
    port: number;
    database: string;
    user: string;
    connected: boolean;
    version: string | null;
    error: string | null;
  };
  userData: string;
  packaged: boolean;
}

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

/* -------------------------------- Acceso ---------------------------------- */

export type UsuarioRol = 'ADMIN' | 'OPERADOR';

export interface AuthUser {
  id: number;
  nombre: string;
  usuario: string;
  rol: UsuarioRol;
  activo: boolean;
  ultimoAcceso: string | null;
}

export interface AuthStatus {
  hasUsers: boolean;
  user: AuthUser | null;
}

export interface LoginInput {
  usuario: string;
  password: string;
}

export interface SetupInput {
  nombre: string;
  usuario: string;
  password: string;
}

export interface ChangePasswordInput {
  actual: string;
  nueva: string;
}

export interface UpdateProfileInput {
  nombre: string;
  usuario: string;
}

export interface UsuarioListItem {
  id: number;
  nombre: string;
  usuario: string;
  rol: UsuarioRol;
  activo: boolean;
  ultimoAcceso: string | null;
  createdAt: string;
}

export interface UserListParams {
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateUserInput {
  nombre: string;
  usuario: string;
  password: string;
  rol: UsuarioRol;
  activo: boolean;
}

export interface UpdateUserInput {
  nombre: string;
  usuario: string;
  rol: UsuarioRol;
  activo: boolean;
}

export interface ResetUserPasswordInput {
  nueva: string;
}

export interface Catalogos {
  tiposTramite: CatalogoItem[];
  mediosPago: CatalogoItem[];
  conceptosCobro: CatalogoItem[];
  conceptosEgreso: CatalogoItem[];
  organismos: CatalogoItem[];
  estados: EstadoOperacion[];
}

/* ----------------------------- Importación Excel ---------------------------- */

export type ImportRowStatus = 'VALID' | 'WARNING' | 'ERROR';

export interface ImportIssue {
  code: string;
  message: string;
}

export interface ImportPreviewRow {
  rowNumber: number;
  status: ImportRowStatus;
  idOrigen: string | null;
  recibo: string | null;
  fecha: string | null;
  placa: string | null;
  tramite: string | null;
  cliente: string | null;
  observaciones: string | null;
  comprador: string | null;
  cedulaComprador: string | null;
  telefonoComprador: string | null;
  transito: string | null;
  telefonoVendedor: string | null;
  totalIngresos: number;
  totalEgresos: number;
  utilidad: number;
  cobros: { concepto: string; valor: number }[];
  egresos: { concepto: string; valor: number }[];
  anulado: boolean;
  duplicada: boolean;
  issues: ImportIssue[];
}

export interface ImportPreviewSummary {
  totalFilas: number;
  validas: number;
  advertencias: number;
  errores: number;
  duplicadas: number;
  conDinero: number;
  sinFecha: number;
  ingresos: number;
  egresos: number;
}

export interface ImportPreviewResult {
  sessionId: string;
  archivo: string;
  hoja: string;
  hojas: string[];
  encabezados: string[];
  summary: ImportPreviewSummary;
  filas: ImportPreviewRow[];
}

export interface ImportExecuteInput {
  sessionId: string;
  incluirAdvertencias: boolean;
  fechaEstimada: string | null;
  conciliar: boolean;
}

export interface ImportResult {
  importId: number;
  totalFilas: number;
  importadas: number;
  duplicadas: number;
  omitidas: number;
  errores: number;
  clientesCreados: number;
  vehiculosCreados: number;
  organismosCreados: number;
  cobrosCreados: number;
  egresosCreados: number;
  tramitesVinculados: number;
  tramitesSinVincular: number;
}

export interface ImportHistoryItem {
  id: number;
  archivo: string;
  hoja: string;
  totalFilas: number;
  importadas: number;
  duplicadas: number;
  omitidas: number;
  estado: string;
  createdAt: string;
}

/* ------------------------------ Mantenimiento ------------------------------ */

export interface DuplicateGroup {
  sistemaId: number;
  sistemaNumero: string;
  excelId: number;
  excelNumero: string;
  fecha: string;
  placa: string | null;
  cliente: string | null;
}

export interface MaintenanceStatus {
  totalOperaciones: number;
  operacionesSistema: number;
  operacionesExcel: number;
  operacionesPrueba: number;
  duplicadosTotal: number;
  duplicados: DuplicateGroup[];
  historicosSinConciliar: number;
  montoSinConciliar: number;
  totalCobros: number;
  totalEgresos: number;
  totalPagos: number;
}

/* ---------------------------------- API ----------------------------------- */

export interface OperationListParams {
  search?: string;
  estado?: EstadoOperacion | '';
  desde?: string | null;
  hasta?: string | null;
  soloConSaldo?: boolean;
  page?: number;
  pageSize?: number;
}

export interface OperationInput {
  fecha: string;
  clienteId: number | null;
  vehiculoId: number | null;
  organismoId: number | null;
  recibo: string | null;
  estado: EstadoOperacion;
  observaciones: string | null;
  tramites: number[];
  comprador: { nombre: string | null; documento: string | null; telefono: string | null } | null;
}

export interface ClientInput {
  nombre: string;
  documento: string | null;
  tipoDocumento: string | null;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  observaciones: string | null;
}

export interface VehicleInput {
  placa: string;
  marca: string | null;
  linea: string | null;
  modelo: string | null;
  anio: number | null;
  vin: string | null;
  clase: string | null;
  servicio: string | null;
  observaciones: string | null;
}

export interface ChargeInput {
  conceptoId: number;
  valor: number;
}

export interface PaymentInput {
  operacionId: number;
  medioPagoId: number;
  fecha: string;
  valor: number;
  referencia: string | null;
  observacion: string | null;
}

export interface PaymentListParams {
  search?: string;
  desde?: string | null;
  hasta?: string | null;
  page?: number;
  pageSize?: number;
}

export interface PaymentPaged extends Paged<Pago> {
  totalValor: number;
  totalAnulados: number;
}

export interface ExpenseInput {
  operacionId: number | null;
  conceptoId: number;
  fecha: string;
  valor: number;
  beneficiario: string | null;
  referencia: string | null;
  observacion: string | null;
}

export interface ExpenseListParams {
  search?: string;
  conceptoId?: number | null;
  desde?: string | null;
  hasta?: string | null;
  page?: number;
  pageSize?: number;
}

export interface ExpensePaged extends Paged<Egreso> {
  totalValor: number;
}

export interface ReportParams extends DateRange {
  agrupacion?: 'mes';
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface Api {
  auth: {
    status(): Promise<AuthStatus>;
    login(input: LoginInput): Promise<AuthUser>;
    setup(input: SetupInput): Promise<AuthUser>;
    logout(): Promise<void>;
    changePassword(input: ChangePasswordInput): Promise<void>;
    updateProfile(input: UpdateProfileInput): Promise<AuthUser>;
  };
  users: {
    list(params: UserListParams): Promise<Paged<UsuarioListItem>>;
    create(input: CreateUserInput): Promise<UsuarioListItem>;
    update(id: number, input: UpdateUserInput): Promise<UsuarioListItem>;
    resetPassword(id: number, input: ResetUserPasswordInput): Promise<void>;
  };
  app: {
    info(): Promise<AppInfo>;
    saveConfig(config: DbConfig): Promise<AppInfo>;
    testConnection(config: DbConfig): Promise<{ ok: boolean; version: string | null; error: string | null }>;
    openUserData(): Promise<void>;
    onNavigate(callback: (path: string) => void): () => void;
  };
  dashboard: {
    get(): Promise<DashboardData>;
  };
  alerts: {
    list(params: VencimientoListParams): Promise<Paged<Vencimiento>>;
    summary(): Promise<AlertasResumen>;
    create(input: VencimientoInput): Promise<Vencimiento>;
    update(id: number, input: VencimientoInput): Promise<void>;
    markContacted(id: number): Promise<void>;
    renew(id: number, input: RenovarVencimientoInput): Promise<RenovarVencimientoResult>;
    dismiss(id: number, motivo: string): Promise<void>;
    reopen(id: number): Promise<void>;
  };
  operations: {
    list(params: OperationListParams): Promise<Paged<OperacionListItem>>;
    get(id: number): Promise<OperacionDetalle>;
    create(input: OperationInput): Promise<{ id: number; numero: string }>;
    update(id: number, input: OperationInput): Promise<void>;
    annul(id: number, motivo: string): Promise<void>;
    saveCharges(id: number, items: ChargeInput[]): Promise<void>;
  };
  clients: {
    list(params: { search?: string; page?: number; pageSize?: number }): Promise<Paged<Cliente>>;
    create(input: ClientInput): Promise<Cliente>;
    update(id: number, input: ClientInput): Promise<void>;
  };
  vehicles: {
    list(params: { search?: string; page?: number; pageSize?: number }): Promise<Paged<Vehiculo>>;
    create(input: VehicleInput): Promise<Vehiculo>;
    update(id: number, input: VehicleInput): Promise<void>;
  };
  payments: {
    list(operacionId: number): Promise<Pago[]>;
    history(params: PaymentListParams): Promise<PaymentPaged>;
    create(input: PaymentInput): Promise<Pago[]>;
    cancel(id: number, motivo: string): Promise<void>;
    recent(limit?: number): Promise<Pago[]>;
  };
  expenses: {
    list(params: ExpenseListParams): Promise<ExpensePaged>;
    create(input: ExpenseInput): Promise<void>;
    cancel(id: number, motivo: string): Promise<void>;
  };
  reports: {
    summary(params: ReportParams): Promise<ReportSummary>;
    byMonth(params: ReportParams): Promise<MonthPoint[]>;
    byConcept(params: ReportParams & { tipo: 'COBRO' | 'EGRESO' }): Promise<ConceptTotal[]>;
    byClient(params: ReportParams): Promise<ClientTotal[]>;
  };
  catalogs: {
    all(): Promise<Catalogos>;
    ensureOrganism(nombre: string): Promise<CatalogoItem>;
  };
  import: {
    preview(): Promise<ImportPreviewResult | null>;
    execute(input: ImportExecuteInput): Promise<ImportResult>;
    history(): Promise<ImportHistoryItem[]>;
  };
  maintenance: {
    status(): Promise<MaintenanceStatus>;
    cleanupDuplicates(confirm: string): Promise<{ deleted: number }>;
    markHistoricalSettled(confirm: string): Promise<{ updated: number }>;
  };
}

declare global {
  interface Window {
    api: Api;
  }
}

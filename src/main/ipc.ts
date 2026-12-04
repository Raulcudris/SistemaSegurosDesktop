import { app, BrowserWindow, ipcMain, shell } from 'electron';

import { getConfig, getDbStatus, reconnect, testConnection } from './db/connection';
import { errorMessage } from './lib/errors';
import type {
  ChangePasswordInput,
  ChargeInput,
  ClientInput,
  CreateUserInput,
  DbConfig,
  ExpenseInput,
  ExpenseListParams,
  ImportExecuteInput,
  LoginInput,
  OperationInput,
  OperationListParams,
  PaymentInput,
  PaymentListParams,
  RenovarVencimientoInput,
  ReportParams,
  ResetUserPasswordInput,
  Result,
  SetupInput,
  UpdateProfileInput,
  UpdateUserInput,
  UserListParams,
  VehicleInput,
  VencimientoInput,
  VencimientoListParams,
} from '../shared/types';

import { notifyUpcomingVencimientos } from './notifications';
import {
  changePassword,
  getAuthStatus,
  login,
  logout,
  requireAuth,
  setup,
  updateProfile,
  validateCurrentSession,
} from './services/auth';
import {
  createVencimiento,
  dismissVencimiento,
  getAlertasResumen,
  listVencimientos,
  markContacted,
  renewVencimiento,
  reopenVencimiento,
  updateVencimiento,
} from './services/alerts';
import { getCatalogs, ensureOrganism } from './services/catalogs';
import { createClient, listClients, updateClient } from './services/clients';
import { getDashboard } from './services/dashboard';
import { cancelExpense, createExpense, listExpenses } from './services/expenses';
import { executeImport, getImportHistory, previewImport } from './services/importer';
import { cleanupDuplicates, getMaintenanceStatus, markHistoricalSettled } from './services/maintenance';
import {
  annulOperation,
  createOperation,
  getOperation,
  listOperations,
  saveCharges,
  updateOperation,
} from './services/operations';
import {
  cancelPayment,
  createPayment,
  listPaymentHistory,
  listPayments,
  recentPayments,
} from './services/payments';
import { getByClient, getByConcept, getMonthlySeries, getSummary } from './services/reports';
import { createVehicle, listVehicles, updateVehicle } from './services/vehicles';
import { createUser, listUsers, resetUserPassword, updateUser } from './services/users';

type Handler = (...args: any[]) => Promise<unknown>;

function appInfo() {
  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    db: getDbStatus(),
    userData: app.getPath('userData'),
    packaged: app.isPackaged,
  };
}

function handle(channel: string, handler: Handler, options: { public?: boolean } = {}): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<Result<unknown>> => {
    try {
      if (!options.public) requireAuth();
      const data = await handler(...args);
      return { ok: true, data };
    } catch (error) {
      console.error(`[ipc] ${channel}:`, error);
      return { ok: false, error: errorMessage(error) };
    }
  });
}

export function registerIpc(): void {
  /* Acceso */
  handle('auth:status', async () => getAuthStatus(), { public: true });
  handle(
    'auth:login',
    async (input: LoginInput) => {
      const user = await login(input);
      void notifyUpcomingVencimientos(() => BrowserWindow.getAllWindows()[0] ?? null);
      return user;
    },
    { public: true },
  );
  handle(
    'auth:setup',
    async (input: SetupInput) => {
      const user = await setup(input);
      void notifyUpcomingVencimientos(() => BrowserWindow.getAllWindows()[0] ?? null);
      return user;
    },
    { public: true },
  );
  handle('auth:logout', async () => {
    logout();
  }, { public: true });
  handle('auth:change-password', async (input: ChangePasswordInput) => changePassword(input));
  handle('auth:update-profile', async (input: UpdateProfileInput) => updateProfile(input));

  /* Usuarios */
  handle('users:list', async (params: UserListParams) => listUsers(params));
  handle('users:create', async (input: CreateUserInput) => createUser(input));
  handle('users:update', async (id: number, input: UpdateUserInput) => updateUser(id, input));
  handle('users:reset-password', async (id: number, input: ResetUserPasswordInput) =>
    resetUserPassword(id, input),
  );

  /* Aplicación */
  handle('app:info', async () => appInfo(), { public: true });
  handle(
    'app:save-config',
    async (config: DbConfig) => {
      const previous = getConfig();
      const result = await reconnect(config);

      if (result.ok) {
        const changedDatabase =
          previous.host !== (config.host || '').trim() ||
          previous.port !== (Number(config.port) || 3306) ||
          previous.database !== (config.database || '').trim();

        if (changedDatabase) logout();
        else await validateCurrentSession();
      }

      return appInfo();
    },
    { public: true },
  );
  handle('app:test-connection', async (config: DbConfig) => testConnection(config), { public: true });
  handle('app:open-user-data', async () => {
    await shell.openPath(app.getPath('userData'));
  });

  /* Tablero */
  handle('dashboard:get', async () => getDashboard());

  /* Alertas de vencimiento */
  handle('alerts:list', async (params: VencimientoListParams) => listVencimientos(params));
  handle('alerts:summary', async () => getAlertasResumen());
  handle('alerts:create', async (input: VencimientoInput) => createVencimiento(input));
  handle('alerts:update', async (id: number, input: VencimientoInput) => updateVencimiento(id, input));
  handle('alerts:contacted', async (id: number) => markContacted(id));
  handle('alerts:renew', async (id: number, input: RenovarVencimientoInput) => renewVencimiento(id, input));
  handle('alerts:dismiss', async (id: number, motivo: string) => dismissVencimiento(id, motivo));
  handle('alerts:reopen', async (id: number) => reopenVencimiento(id));

  /* Operaciones */
  handle('operations:list', async (params: OperationListParams) => listOperations(params));
  handle('operations:get', async (id: number) => getOperation(id));
  handle('operations:create', async (input: OperationInput) => createOperation(input));
  handle('operations:update', async (id: number, input: OperationInput) => updateOperation(id, input));
  handle('operations:annul', async (id: number, motivo: string) => annulOperation(id, motivo));
  handle('operations:save-charges', async (id: number, items: ChargeInput[]) => saveCharges(id, items));

  /* Clientes */
  handle('clients:list', async (params: { search?: string; page?: number; pageSize?: number }) =>
    listClients(params),
  );
  handle('clients:create', async (input: ClientInput) => createClient(input));
  handle('clients:update', async (id: number, input: ClientInput) => updateClient(id, input));

  /* Vehículos */
  handle('vehicles:list', async (params: { search?: string; page?: number; pageSize?: number }) =>
    listVehicles(params),
  );
  handle('vehicles:create', async (input: VehicleInput) => createVehicle(input));
  handle('vehicles:update', async (id: number, input: VehicleInput) => updateVehicle(id, input));

  /* Pagos */
  handle('payments:list', async (operacionId: number) => listPayments(operacionId));
  handle('payments:history', async (params: PaymentListParams) => listPaymentHistory(params));
  handle('payments:create', async (input: PaymentInput) => createPayment(input));
  handle('payments:cancel', async (id: number, motivo: string) => cancelPayment(id, motivo));
  handle('payments:recent', async (limit?: number) => recentPayments(limit));

  /* Egresos */
  handle('expenses:list', async (params: ExpenseListParams) => listExpenses(params));
  handle('expenses:create', async (input: ExpenseInput) => createExpense(input));
  handle('expenses:cancel', async (id: number, motivo: string) => cancelExpense(id, motivo));

  /* Reportes */
  handle('reports:summary', async (params: ReportParams) => getSummary(params));
  handle('reports:monthly', async (params: ReportParams) => getMonthlySeries(params));
  handle('reports:by-concept', async (params: ReportParams & { tipo: 'COBRO' | 'EGRESO' }) =>
    getByConcept(params),
  );
  handle('reports:by-client', async (params: ReportParams) => getByClient(params));

  /* Catálogos */
  handle('catalogs:all', async () => getCatalogs());
  handle('catalogs:ensure-organism', async (nombre: string) => ensureOrganism(nombre));

  /* Importación */
  handle('import:preview', async () => previewImport());
  handle('import:execute', async (input: ImportExecuteInput) => executeImport(input));
  handle('import:history', async () => getImportHistory());

  /* Mantenimiento */
  handle('maintenance:status', async () => getMaintenanceStatus());
  handle('maintenance:cleanup', async (confirm: string) => cleanupDuplicates(confirm));
  handle('maintenance:settle', async (confirm: string) => markHistoricalSettled(confirm));
}

import { contextBridge, ipcRenderer } from 'electron';

import type { Api } from '../shared/types';

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const response = (await ipcRenderer.invoke(channel, ...args)) as
    | { ok: true; data: T }
    | { ok: false; error: string };

  if (response && typeof response === 'object' && 'ok' in response) {
    if (!response.ok) throw new Error(response.error || 'Ocurrió un error inesperado.');
    return response.data;
  }

  return response as T;
}

const api: Api = {
  auth: {
    status: () => invoke('auth:status'),
    login: (input) => invoke('auth:login', input),
    setup: (input) => invoke('auth:setup', input),
    logout: () => invoke('auth:logout'),
    changePassword: (input) => invoke('auth:change-password', input),
    updateProfile: (input) => invoke('auth:update-profile', input),
  },
  users: {
    list: (params) => invoke('users:list', params),
    create: (input) => invoke('users:create', input),
    update: (id, input) => invoke('users:update', id, input),
    resetPassword: (id, input) => invoke('users:reset-password', id, input),
  },
  app: {
    info: () => invoke('app:info'),
    saveConfig: (config) => invoke('app:save-config', config),
    testConnection: (config) => invoke('app:test-connection', config),
    openUserData: () => invoke('app:open-user-data'),
    onNavigate: (callback) => {
      const listener = (_event: unknown, path: string) => callback(path);
      ipcRenderer.on('app:navigate', listener);
      return () => ipcRenderer.removeListener('app:navigate', listener);
    },
  },
  dashboard: {
    get: () => invoke('dashboard:get'),
  },
  alerts: {
    list: (params) => invoke('alerts:list', params),
    summary: () => invoke('alerts:summary'),
    create: (input) => invoke('alerts:create', input),
    update: (id, input) => invoke('alerts:update', id, input),
    markContacted: (id) => invoke('alerts:contacted', id),
    renew: (id, input) => invoke('alerts:renew', id, input),
    dismiss: (id, motivo) => invoke('alerts:dismiss', id, motivo),
    reopen: (id) => invoke('alerts:reopen', id),
  },
  operations: {
    list: (params) => invoke('operations:list', params),
    get: (id) => invoke('operations:get', id),
    create: (input) => invoke('operations:create', input),
    update: (id, input) => invoke('operations:update', id, input),
    annul: (id, motivo) => invoke('operations:annul', id, motivo),
    saveCharges: (id, items) => invoke('operations:save-charges', id, items),
  },
  clients: {
    list: (params) => invoke('clients:list', params),
    create: (input) => invoke('clients:create', input),
    update: (id, input) => invoke('clients:update', id, input),
  },
  vehicles: {
    list: (params) => invoke('vehicles:list', params),
    create: (input) => invoke('vehicles:create', input),
    update: (id, input) => invoke('vehicles:update', id, input),
  },
  payments: {
    list: (operacionId) => invoke('payments:list', operacionId),
    history: (params) => invoke('payments:history', params),
    create: (input) => invoke('payments:create', input),
    cancel: (id, motivo) => invoke('payments:cancel', id, motivo),
    recent: (limit) => invoke('payments:recent', limit),
  },
  expenses: {
    list: (params) => invoke('expenses:list', params),
    create: (input) => invoke('expenses:create', input),
    cancel: (id, motivo) => invoke('expenses:cancel', id, motivo),
  },
  reports: {
    summary: (params) => invoke('reports:summary', params),
    byMonth: (params) => invoke('reports:monthly', params),
    byConcept: (params) => invoke('reports:by-concept', params),
    byClient: (params) => invoke('reports:by-client', params),
  },
  catalogs: {
    all: () => invoke('catalogs:all'),
    ensureOrganism: (nombre) => invoke('catalogs:ensure-organism', nombre),
  },
  import: {
    preview: () => invoke('import:preview'),
    execute: (input) => invoke('import:execute', input),
    history: () => invoke('import:history'),
  },
  maintenance: {
    status: () => invoke('maintenance:status'),
    cleanupDuplicates: (confirm) => invoke('maintenance:cleanup', confirm),
    markHistoricalSettled: (confirm) => invoke('maintenance:settle', confirm),
  },
};

contextBridge.exposeInMainWorld('api', api);

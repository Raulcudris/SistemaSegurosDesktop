import type { Api } from '../../shared/types';

const bridge = (window as unknown as { api?: Api }).api;

if (!bridge) {
  throw new Error('La aplicación no está ejecutándose dentro de Electron.');
}

export const api: Api = bridge;

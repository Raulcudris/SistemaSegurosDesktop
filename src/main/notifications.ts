import { Notification, type BrowserWindow } from 'electron';

import { todayISO } from './lib/dates';
import { getAlertNotificationSummary } from './services/alerts';
import { getCurrentUser } from './services/auth';
import { getSetting, setSetting } from './services/settings';

const LAST_NOTICE_KEY = 'alertas_ultimo_aviso';

/**
 * Muestra un único resumen diario de vencimientos. No se ejecuta en modo de
 * pruebas y no interrumpe el arranque si el sistema no soporta notificaciones.
 */
export async function notifyUpcomingVencimientos(getWindow: () => BrowserWindow | null): Promise<void> {
  try {
    if (!getCurrentUser()) return;
    if (!Notification.isSupported()) return;

    const summary = await getAlertNotificationSummary();
    if (summary.total === 0) return;

    const today = todayISO();
    if ((await getSetting(LAST_NOTICE_KEY)) === today) return;

    const notification = new Notification({
      title:
        summary.total === 1
          ? 'Tienes 1 servicio por vencer'
          : `Tienes ${summary.total} servicios por vencer`,
      body: summary.detalle,
    });

    notification.on('click', () => {
      const window = getWindow();
      if (!window) return;
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
      window.webContents.send('app:navigate', '/alertas');
    });

    notification.show();
    await setSetting(LAST_NOTICE_KEY, today, 'Fecha del último aviso diario de vencimientos.');
  } catch (error) {
    console.error('[notifications] No se pudo mostrar el aviso de vencimientos:', error);
  }
}

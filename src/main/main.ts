import { app, BrowserWindow, dialog, Menu, nativeImage, shell } from 'electron';
import path from 'node:path';

import { closePool, getDbStatus, initDatabase } from './db/connection';
import { registerIpc } from './ipc';
import { notifyUpcomingVencimientos } from './notifications';
import { getAlertasResumen } from './services/alerts';
import { getAuthStatus } from './services/auth';
import { getCatalogs } from './services/catalogs';
import { getDashboard } from './services/dashboard';
import { previewFile } from './services/importer';
import { getMaintenanceStatus } from './services/maintenance';
import { listOperations } from './services/operations';
import { listPaymentHistory } from './services/payments';
import { getSummary } from './services/reports';

let mainWindow: BrowserWindow | null = null;

process.on('uncaughtException', (error) => {
  console.error('[main] Excepción no controlada:', error);
  if (process.env.SMOKE_TEST !== '1' && !process.env.SMOKE_IMPORT) {
    dialog.showErrorBox('Error inesperado', error.message);
  }
});

function createWindow(): void {
  const preload = path.join(__dirname, '../preload/preload.js');
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '../../build/icon.png');
  const windowIcon = nativeImage.createFromPath(iconPath);

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 720,
    show: false,
    title: 'DESCAR · Sistema Seguro',
    icon: windowIcon.isEmpty() ? undefined : windowIcon,
    backgroundColor: '#0b1220',
    autoHideMenuBar: true,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  // Identificador propio para que Windows no reutilice el icono de Electron
  // de instalaciones anteriores. Debe fijarse antes de mostrar la ventana.
  app.setAppUserModelId('com.descar.sistema-seguro');

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  const devServer = process.env.VITE_DEV_SERVER_URL;
  if (devServer) {
    void mainWindow.loadURL(devServer);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist-renderer/index.html'));
  }

  // Ruta inicial opcional para pruebas controladas o accesos directos.
  if (process.env.START_ROUTE) {
    mainWindow.webContents.once('did-finish-load', () => {
      mainWindow?.webContents.send('app:navigate', process.env.START_ROUTE);
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function runSmokeTest(): Promise<void> {
  await initDatabase();
  const status = getDbStatus();

  if (!status.connected) {
    console.error('SMOKE_FAIL', status.error);
    app.exit(1);
    return;
  }

  const [
    dashboard,
    catalogs,
    operations,
    pendingOperations,
    paymentHistory,
    maintenance,
    summary,
    alertas,
    acceso,
  ] = await Promise.all([
    getDashboard(),
    getCatalogs(),
    listOperations({ page: 1, pageSize: 5 }),
    listOperations({ page: 1, pageSize: 5, soloConSaldo: true }),
    listPaymentHistory({ page: 1, pageSize: 5 }),
    getMaintenanceStatus(),
    getSummary({ desde: '2025-01-01', hasta: '2025-12-31' }),
    getAlertasResumen(),
    getAuthStatus(),
  ]);

  console.log(
    'SMOKE_OK',
    JSON.stringify(
      {
        db: status,
        dashboard: {
          kpiMes: dashboard.kpiMes,
          kpiHistorico: dashboard.kpiHistorico,
          cartera: dashboard.cartera,
          serieMeses: dashboard.serie.length,
          alertas: dashboard.alertas.length,
          vencimientos: dashboard.vencimientos.resumen,
        },
        catalogos: {
          tiposTramite: catalogs.tiposTramite.length,
          conceptosCobro: catalogs.conceptosCobro.length,
          conceptosEgreso: catalogs.conceptosEgreso.length,
          mediosPago: catalogs.mediosPago.length,
          organismos: catalogs.organismos.length,
        },
        operaciones: {
          total: operations.total,
          muestra: operations.items.length,
          conSaldo: pendingOperations.total,
        },
        pagos: {
          total: paymentHistory.total,
          recaudado: paymentHistory.totalValor,
          anulados: paymentHistory.totalAnulados,
          muestra: paymentHistory.items.length,
        },
        mantenimiento: {
          totalOperaciones: maintenance.totalOperaciones,
          duplicados: maintenance.duplicadosTotal,
          historicosSinConciliar: maintenance.historicosSinConciliar,
        },
        reporte2025: summary,
        alertasVencimiento: alertas,
        acceso,
      },
      null,
      2,
    ),
  );

  app.exit(0);
}

async function runImportPreview(filePath: string): Promise<void> {
  try {
    await initDatabase();
    const status = getDbStatus();

    if (!status.connected) {
      console.error('SMOKE_IMPORT_FAIL', status.error);
      app.exit(1);
      return;
    }

    const preview = await previewFile(filePath);
    const nuevas = preview.filas.filter((row) => !row.duplicada);
    const errores = preview.filas.filter((row) => row.status === 'ERROR');
    const sinFecha = nuevas.filter((row) => !row.fecha);

    const sample = (rows: typeof nuevas) =>
      rows.slice(0, 6).map((row) => ({
        fila: row.rowNumber,
        estado: row.status,
        fecha: row.fecha,
        idOrigen: row.idOrigen,
        recibo: row.recibo,
        placa: row.placa,
        cliente: row.cliente,
        ingresos: row.totalIngresos,
        egresos: row.totalEgresos,
        problemas: row.issues.map((issue) => `${issue.code}: ${issue.message}`),
      }));

    console.log(
      'SMOKE_IMPORT_OK',
      JSON.stringify(
        {
          archivo: preview.archivo,
          hoja: preview.hoja,
          encabezados: preview.encabezados.length,
          summary: preview.summary,
          nuevas: nuevas.length,
          nuevasValidas: nuevas.filter((row) => row.status === 'VALID').length,
          nuevasAdvertencias: nuevas.filter((row) => row.status === 'WARNING').length,
          nuevasErrores: nuevas.filter((row) => row.status === 'ERROR').length,
          nuevasSinFecha: sinFecha.length,
          nuevasConDinero: nuevas.filter((row) => row.totalIngresos > 0 || row.totalEgresos > 0).length,
          nuevasSinPlaca: nuevas.filter((row) => !row.placa).length,
          nuevasSinCliente: nuevas.filter((row) => !row.cliente).length,
          nuevasSinTramite: nuevas.filter((row) => !row.tramite).length,
          nuevasVacias: nuevas.filter(
            (row) =>
              !row.placa &&
              !row.cliente &&
              !row.tramite &&
              !row.recibo &&
              row.totalIngresos === 0 &&
              row.totalEgresos === 0,
          ).length,
          nuevasConFecha: nuevas.filter((row) => row.fecha).length,
          fechasNuevas: [...new Set(nuevas.map((row) => row.fecha).filter((fecha): fecha is string => Boolean(fecha)))].sort(),
          ingresosNuevos: nuevas.reduce((total, row) => total + row.totalIngresos, 0),
          egresosNuevos: nuevas.reduce((total, row) => total + row.totalEgresos, 0),
          muestraNuevas: sample(nuevas),
          muestraConFecha: sample(nuevas.filter((row) => row.fecha)),
          muestraVacias: sample(
            nuevas.filter(
              (row) =>
                !row.placa &&
                !row.cliente &&
                !row.tramite &&
                !row.recibo &&
                row.totalIngresos === 0 &&
                row.totalEgresos === 0,
            ),
          ),
          muestraErrores: sample(errores),
          muestraSinFecha: sample(sinFecha),
        },
        null,
        2,
      ),
    );

    app.exit(0);
  } catch (error) {
    console.error('SMOKE_IMPORT_FAIL', error);
    app.exit(1);
  }
}

const isCliMode = process.env.SMOKE_TEST === '1' || Boolean(process.env.SMOKE_IMPORT);
const gotTheLock = isCliMode || app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    if (process.env.SMOKE_IMPORT) {
      await runImportPreview(process.env.SMOKE_IMPORT);
      return;
    }

    if (process.env.SMOKE_TEST === '1') {
      await runSmokeTest();
      return;
    }

    await initDatabase();
    registerIpc();
    createWindow();

    const checkAlerts = () => void notifyUpcomingVencimientos(() => mainWindow);
    setTimeout(checkAlerts, 1_800);
    const alertTimer = setInterval(checkAlerts, 6 * 60 * 60 * 1000);
    alertTimer.unref();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    void closePool();
  });
}

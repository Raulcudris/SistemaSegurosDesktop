/**
 * Genera las capturas del manual con Chrome headless sobre el modo demo.
 * Uso: node manual/capture.mjs
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9223;
const BASE = 'http://localhost:5173/manual.html';
const OUT_DIR = path.resolve('manual/img');
const WIDTH = 1440;
const PROFILE = await mkdtemp(path.join(os.tmpdir(), 'descar-manual-capture-'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

await mkdir(OUT_DIR, { recursive: true });

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${PROFILE}`,
    `--remote-debugging-port=${PORT}`,
    '--window-size=1440,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function waitForChrome() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (response.ok) return response.json();
    } catch {
      // Chrome aún no está listo.
    }
    await sleep(150);
  }
  throw new Error('Chrome no inició el puerto de depuración.');
}

const version = await waitForChrome();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let messageId = 0;
const pending = new Map();

ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (!message.id) return;
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  if (message.error) request.reject(new Error(message.error.message));
  else request.resolve(message.result);
});

function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++messageId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
}

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });

await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send(
  'Emulation.setDeviceMetricsOverride',
  { width: WIDTH, height: 900, deviceScaleFactor: 1, mobile: false },
  sessionId,
);

async function evaluate(script) {
  return send('Runtime.evaluate', { expression: script, awaitPromise: true }, sessionId);
}

const clickButton = (text) =>
  `(() => {
    const button = [...document.querySelectorAll('button')].find((item) =>
      (item.textContent ?? '').trim().includes(${JSON.stringify(text)}),
    );
    if (button) button.click();
    return Boolean(button);
  })()`;

const scrollToText = (text) =>
  `(() => {
    const node = [...document.querySelectorAll('h2, h3, p, span')].find(
      (item) => (item.textContent ?? '').trim() === ${JSON.stringify(text)},
    );
    if (node) node.scrollIntoView({ block: 'start' });
    return Boolean(node);
  })()`;

async function capture(name, options) {
  const { url, height = 900, fullPage = false, action, scrollTo, wait = 2000 } = options;

  await send(
    'Emulation.setDeviceMetricsOverride',
    { width: WIDTH, height, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );
  await send('Page.navigate', { url: BASE + url }, sessionId);
  await sleep(wait);

  if (action) {
    await evaluate(action);
    await sleep(700);
  }

  if (scrollTo) {
    await evaluate(scrollToText(scrollTo));
    await sleep(500);
  }

  const params = { format: 'png', fromSurface: true, captureBeyondViewport: fullPage };

  if (fullPage) {
    const metrics = await send('Page.getLayoutMetrics', {}, sessionId);
    const contentHeight = Math.min(Math.ceil(metrics.cssContentSize.height), 5000);
    params.clip = { x: 0, y: 0, width: WIDTH, height: contentHeight, scale: 1 };
  }

  const result = await send('Page.captureScreenshot', params, sessionId);
  await writeFile(path.join(OUT_DIR, `${name}.png`), Buffer.from(result.data, 'base64'));
  process.stdout.write(`✓ ${name}.png\n`);
}

const shots = [
  { name: '01-primer-ingreso', url: '?setup=1#/login' },
  { name: '02-iniciar-sesion', url: '?noauth=1#/login' },
  { name: '03-tablero', url: '#/', height: 1150 },
  { name: '04-operaciones', url: '#/operaciones' },
  { name: '05-nueva-operacion', url: '#/operaciones/nueva', height: 1200 },
  { name: '06-detalle-operacion', url: '#/operaciones/1', height: 1300 },
  { name: '07-clientes', url: '#/clientes', height: 1000 },
  { name: '08-vehiculos', url: '#/vehiculos', height: 1000 },
  { name: '09-alertas', url: '#/alertas', height: 1150 },
  { name: '10-pagos', url: '#/pagos', height: 860 },
  { name: '11-egresos', url: '#/egresos', height: 1050 },
  { name: '12-reportes', url: '#/reportes', height: 1250 },
  { name: '13-importar', url: '#/importar', height: 1000 },
  { name: '14-mantenimiento', url: '#/mantenimiento', height: 1150 },
  { name: '15-usuarios', url: '#/usuarios' },
  {
    name: '16-nuevo-usuario',
    url: '?capture=16#/usuarios',
    action: clickButton('Nuevo usuario'),
  },
  {
    name: '17-restablecer-contrasena',
    url: '?capture=17#/usuarios',
    action: clickButton('Contraseña'),
  },
  { name: '18-configuracion', url: '#/configuracion', height: 1100 },
  {
    name: '19-mi-perfil-y-seguridad',
    url: '#/configuracion',
    scrollTo: 'Mi perfil',
    height: 900,
  },
];

for (const shot of shots) {
  try {
    await capture(shot.name, shot);
  } catch (error) {
    process.stdout.write(`✗ ${shot.name}: ${error.message}\n`);
  }
}

await send('Target.closeTarget', { targetId });
ws.close();
chrome.kill();
await rm(PROFILE, { recursive: true, force: true }).catch(() => undefined);
process.stdout.write(`Capturas guardadas en ${OUT_DIR}\n`);

/**
 * Genera manual/manual-usuario.pdf a partir de manual/manual-usuario.html.
 * Uso: node manual/build-pdf.mjs
 */
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9225;
const HTML = path.resolve('manual/manual-usuario.html');
const PDF = path.resolve('manual/manual-usuario.pdf');
const PROFILE = path.join(os.tmpdir(), 'descar-manual-pdf-profile');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${PROFILE}`,
    `--remote-debugging-port=${PORT}`,
    '--window-size=1200,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function waitForChrome() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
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

const fileUrl = pathToFileURL(HTML).href;
await send('Page.navigate', { url: fileUrl }, sessionId);

// Espera a que el documento y todas las imágenes estén listos.
for (let attempt = 0; attempt < 100; attempt += 1) {
  const result = await send(
    'Runtime.evaluate',
    {
      expression: `(async () => {
        if (document.readyState !== 'complete') return false;
        await document.fonts.ready;
        const images = [...document.images];
        await Promise.all(images.map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        })));
        return true;
      })()`,
      awaitPromise: true,
      returnByValue: true,
    },
    sessionId,
  );
  if (result.result?.value === true) break;
  await sleep(200);
}

const footer = `
<div style="width:100%; padding:0 14mm; font-family:'Segoe UI',Arial,sans-serif; font-size:7.5px; color:#64748b; display:flex; justify-content:space-between; align-items:center;">
  <span>DESCAR · Manual de usuario · Sistema Seguro v1.0.0 · Manual v1.2</span>
  <span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>
</div>`;

const { data } = await send(
  'Page.printToPDF',
  {
    printBackground: true,
    paperWidth: 8.27,
    paperHeight: 11.69,
    marginTop: 0.55,
    marginBottom: 0.72,
    marginLeft: 0.55,
    marginRight: 0.55,
    displayHeaderFooter: true,
    headerTemplate: '<span style="font-size:0"></span>',
    footerTemplate: footer,
    preferCSSPageSize: false,
    scale: 1,
  },
  sessionId,
);

await writeFile(PDF, Buffer.from(data, 'base64'));
console.log(`PDF generado: ${PDF}`);

ws.close();
chrome.kill();

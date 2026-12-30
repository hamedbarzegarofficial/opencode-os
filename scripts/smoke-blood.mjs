/* Focused browser smoke for the Blood server: opens the desktop served by
 * http://127.0.0.1:4174, opens Terminal, types a command, verifies output. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import WebSocket from 'ws';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const PORT = 9334;
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174';
const OUT = '/tmp/ocos-check';
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=/tmp/ocos-chrome-blood-' + process.pid, '--no-first-run', '--no-sandbox',
  '--disable-gpu', '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitDebugger() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return; } catch {}
    await sleep(200);
  }
  throw new Error('Chrome did not expose its debugger');
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = new Map();
    ws.on('message', raw => {
      const msg = JSON.parse(raw);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) (this.handlers.get(msg.method) || []).forEach(fn => fn(msg.params));
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
}

const problems = [];
try {
  await waitDebugger();
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { maxPayload: 64 * 1024 * 1024 });
  await new Promise(r => ws.on('open', r));
  const c = new CDP(ws);

  c.on('Runtime.exceptionThrown', p => problems.push('EXCEPTION: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text)));
  c.on('Runtime.consoleAPICalled', p => {
    if (!['error', 'warning', 'assert'].includes(p.type)) return;
    const text = p.args.map(a => a.value ?? a.description ?? '').join(' ');
    if (/WebGPU adapter unavailable/.test(text)) return;
    problems.push(`CONSOLE ${p.type}: ${text}`);
  });
  c.on('Network.responseReceived', p => {
    if (p.response.status >= 400) problems.push(`HTTP ${p.response.status}: ${p.response.url}`);
  });

  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: BASE });
  await sleep(2200);

  const evalJs = async expr => {
    const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) problems.push('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  };
  const shot = async name => {
    const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'));
  };

  await evalJs(`(() => { const b = [...document.querySelectorAll('.desk-icon')].find(x => x.querySelector('.desk-label')?.textContent === 'Terminal'); b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return true; })()`);
  await sleep(1600);

  const mode = await evalJs(`fetch('/api/term/caps').then(r => r.json()).then(j => j.mode)`);
  if (mode !== 'poll') problems.push(`CAPS: expected poll mode from the Blood server, got ${mode}`);

  const clickAt = await evalJs(`(() => { const el = document.querySelector('.term-host:not([style*="none"]) .xterm-screen'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (clickAt) {
    await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: clickAt.x, y: clickAt.y, button: 'left', clickCount: 1 });
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: clickAt.x, y: clickAt.y, button: 'left', clickCount: 1 });
    await sleep(250);
  }
  for (const ch of 'echo POLL_OK') await c.send('Input.dispatchKeyEvent', { type: 'char', text: ch });
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await sleep(1800);
  await shot('20-blood-terminal');

  const screenText = await evalJs(`document.querySelector('.xterm-rows')?.textContent || ''`);
  const ok = typeof screenText === 'string' && screenText.replace(/\\s+/g, ' ').includes('POLL_OK');
  if (!ok) problems.push('TERMINAL: POLL_OK not found on the xterm screen');

  await evalJs(`(() => { const b = [...document.querySelectorAll('.desk-icon')].find(x => x.querySelector('.desk-label')?.textContent === 'Files'); b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return true; })()`);
  await sleep(1800);
  await shot('21-blood-files');
  const fileCount = await evalJs(`document.querySelectorAll('.file-card, .file-list tbody tr').length`);
  if (!fileCount) problems.push('FILES: no entries rendered');
  const withSize = await evalJs(`[...document.querySelectorAll('.file-card .file-sub')].some(x => /B|KB|MB|GB/.test(x.textContent))`);
  if (!withSize) problems.push('FILES: entries show no sizes');

  // chunked upload through the Files app, then clean it up through the trash API
  const uploadName = `smoke-upload-${process.pid}.txt`;
  await evalJs(`(() => {
    const filesApp = [...document.querySelectorAll('.files')].pop();
    const dt = new DataTransfer();
    dt.items.add(new File(['hello from blood'], '${uploadName}', { type: 'text/plain' }));
    filesApp.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  })()`);
  await sleep(1600);
  const appeared = await evalJs(`[...document.querySelectorAll('.file-card .file-name')].map(x => x.textContent).includes('${uploadName}')`);
  if (!appeared) problems.push('UPLOAD: the dropped file did not appear in Files');
  await shot('22-blood-upload');
  await evalJs(`(async () => {
    const headers = { 'Content-Type': 'application/json' };
    await fetch('/api/fs/trash', { method: 'POST', headers, body: JSON.stringify({ paths: ['${uploadName}'] }) });
    const t = await (await fetch('/api/trash')).json();
    const ids = t.items.filter(i => i.name === '${uploadName}').map(i => i.id);
    await fetch('/api/trash/delete', { method: 'POST', headers, body: JSON.stringify({ ids }) });
    return ids.length;
  })()`);
} catch (err) {
  problems.push('SCRIPT: ' + err.message);
} finally {
  chrome.kill();
}

console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'NO CONSOLE ERRORS');

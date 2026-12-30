/* Headless smoke test: boots the desktop in Chrome, opens apps, types in the
 * terminal, captures console errors, and saves screenshots. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import WebSocket from 'ws';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const PORT = 9333;
const OUT = '/tmp/ocos-check';
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=/tmp/ocos-chrome-profile-' + process.pid, '--no-first-run', '--no-sandbox',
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
    if (/WebGPU adapter unavailable/.test(text)) return; // headless Chrome has no GPU
    problems.push(`CONSOLE ${p.type}: ${text}`);
  });
  c.on('Log.entryAdded', p => { if (p.entry.level === 'error') problems.push('LOG: ' + p.entry.text); });

  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Log.enable');
  await c.send('Network.enable');
  c.on('Network.responseReceived', p => {
    if (p.response.status >= 400) problems.push(`HTTP ${p.response.status}: ${p.response.url}`);
  });
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: 'http://127.0.0.1:4173/' });
  await sleep(2500);

  const shot = async name => {
    const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'));
  };
  const evalJs = async expr => {
    const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) problems.push('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  };
  const openByName = name => evalJs(`(() => { const b = [...document.querySelectorAll('.desk-icon')].find(x => x.querySelector('.desk-label')?.textContent === '${name}'); if (!b) throw new Error('no icon ${name}'); b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return true; })()`);

  await shot('01-desktop');

  await openByName('Files'); await sleep(1400); await shot('02-files');
  const junk = await evalJs(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const hits = []; while (w.nextNode()) { const t = w.currentNode; if (/^(undefined|null|NaN|\\[object Object\\])$/.test(t.textContent.trim())) hits.push((t.parentElement?.className || t.parentElement?.tagName) + ': ' + t.textContent.trim()); } return hits; })()`);
  if (junk && junk.length) problems.push('JUNK TEXT: ' + junk.join(' | '));
  await openByName('Terminal'); await sleep(1600); await shot('03-terminal');
  await openByName('OpenCode'); await sleep(2600); await shot('15-opencode');

  // type into the terminal through real key events
  await evalJs(`document.querySelector('.term-host:not([style*="none"]) .xterm-helper-textarea')?.focus()`);
  for (const ch of 'ls -la') await c.send('Input.dispatchKeyEvent', { type: 'char', text: ch });
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await sleep(900);
  await shot('04-terminal-typed');

  await evalJs(`import('/js/apps/editor.js').then(m => m.openEditor({ path: 'Documents/Default Project/opencode-os/package.json' }))`);
  await sleep(4500);
  await shot('05-editor');

  await openByName('System'); await sleep(2600); await shot('06-system');
  await openByName('Settings'); await sleep(900); await shot('07-settings');

  await evalJs(`window.toggleLauncher()`); await sleep(500); await shot('08-launcher');
  await evalJs(`window.closeLauncher()`);

  await evalJs(`import('/js/apps/preview.js').then(m => m.openPreview({ path: 'Documents/Default Project/opencode-os/public/vendor/fonts/Geist-Variable.woff2' }))`);
  await sleep(800);
  await shot('11-preview');

  const imgName = await evalJs(`fetch('/api/fs/list?path=Pictures/BingWallpaper').then(r => r.json()).then(d => (d.entries.find(e => /\\.(jpg|jpeg|png)$/i.test(e.name)) || {}).name)`);
  if (imgName) {
    await evalJs(`import('/js/apps/preview.js').then(m => m.openPreview({ path: 'Pictures/BingWallpaper/${imgName}' }))`);
    await sleep(1500);
    await shot('14-image-preview');
  }
  /* ---- end-to-end: upload -> trash -> empty trash ---- */
  await evalJs(`fetch('/api/fs/mkdir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: '.ocos-smoke' }) })`);
  await evalJs(`import('/js/apps/files.js').then(m => m.openFiles({ path: '.ocos-smoke' }))`);
  await sleep(900);
  await evalJs(`(() => {
    const filesApp = [...document.querySelectorAll('.files')].pop();
    const dt = new DataTransfer();
    dt.items.add(new File(['hello from the smoke test'], 'smoke-note.txt', { type: 'text/plain' }));
    filesApp.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  })()`);
  await sleep(1200);
  const uploaded = await evalJs(`[...document.querySelectorAll('.file-card .file-name')].map(x => x.textContent).includes('smoke-note.txt')`);
  if (!uploaded) problems.push('UPLOAD: smoke-note.txt did not appear in the listing');
  await shot('12-uploaded');

  await evalJs(`(() => {
    const card = [...document.querySelectorAll('.file-card')].find(c => c.querySelector('.file-name')?.textContent === 'smoke-note.txt');
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 400, clientY: 400 }));
    const item = [...document.querySelectorAll('#context-menu .menu-item')].find(b => b.textContent.includes('Move to Trash'));
    item.click();
    return true;
  })()`);
  await sleep(900);
  const gone = await evalJs(`![...document.querySelectorAll('.file-card .file-name')].map(x => x.textContent).includes('smoke-note.txt')`);
  if (!gone) problems.push('TRASH: smoke-note.txt still listed after Move to Trash');

  await evalJs(`(() => {
    const filesApp = [...document.querySelectorAll('.files')].pop();
    [...filesApp.querySelectorAll('.rail-item')].find(b => b.textContent.trim() === 'Trash').click();
    return true;
  })()`);
  await sleep(900);
  await evalJs(`(() => {
    const btn = [...document.querySelectorAll('.files-statusbar .btn')].find(b => b.textContent.includes('Empty Trash'));
    btn?.click();
    return !!btn;
  })()`);
  await sleep(400);
  await evalJs(`(() => {
    const b = [...document.querySelectorAll('.dialog .btn')].find(x => x.textContent.trim() === 'Empty Trash');
    b?.click(); return !!b;
  })()`);
  await sleep(900);
  const trashEmpty = await evalJs(`document.querySelector('.files .empty-state')?.textContent.includes('Trash is empty') ?? false`);
  if (!trashEmpty) problems.push('TRASH: trash did not empty');
  await shot('13-trash');

  // dark theme pass
  await evalJs(`import('/js/state.js').then(m => m.saveSettings({ theme: 'dark' }))`);
  await sleep(700);
  await shot('09-dark');

  // mobile pass: close everything, then check Files as a full-screen sheet
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evalJs(`import('/js/wm.js').then(m => m.getWindows().forEach(w => w.close()))`);
  await sleep(600);
  await evalJs(`import('/js/apps/files.js').then(m => m.openFiles({}))`);
  await sleep(1400);
  await shot('10-mobile');
} catch (err) {
  problems.push('SCRIPT: ' + err.message);
} finally {
  chrome.kill();
}

console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'NO CONSOLE ERRORS');

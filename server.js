/* OpenCode OS - local desktop-style web shell for this machine.
 * Real filesystem, real PTY terminal, bound to 127.0.0.1 only. */
'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { WebSocketServer } = require('ws');
let pty = null;
try { pty = require('node-pty'); } catch (e) { console.warn('node-pty unavailable, terminal falls back to pipes:', e.message); }
const { spawn: spawnChild } = require('child_process');

const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1';
const ROOT = path.resolve(process.env.OPENCODE_OS_ROOT || os.homedir());
const APP = __dirname;
const PUBLIC = path.join(APP, 'public');
const DATA = process.env.OPENCODE_OS_DATA || path.join(APP, 'data');
const TRASH = path.join(DATA, 'trash');
const TRASH_META = path.join(DATA, 'trash.json');
const RECENT = path.join(DATA, 'recent.json');
const AUDIT = path.join(DATA, 'audit.log');
const MAX_UPLOAD = Number(process.env.MAX_UPLOAD || 256 * 1024 * 1024);
const MAX_TEXT = 2 * 1024 * 1024;

for (const d of [DATA, TRASH]) fs.mkdirSync(d, { recursive: true });

/* ---------- small helpers ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.map': 'application/json', '.md': 'text/markdown; charset=utf-8',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm',
};

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function fail(res, code, message) { json(res, code, { error: message }); }

function readBody(req, max = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > max) { reject(Object.assign(new Error('Body too large'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req);
  try { return JSON.parse(buf.toString('utf8') || '{}'); } catch { throw Object.assign(new Error('Invalid JSON'), { code: 400 }); }
}

function audit(action, target, result) {
  const line = JSON.stringify({ t: new Date().toISOString(), action, target, result }) + '\n';
  fs.appendFile(AUDIT, line, () => {});
}

function resolveSafe(rel) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const p = path.resolve(ROOT, clean);
  if (p !== ROOT && !p.startsWith(ROOT + path.sep)) {
    throw Object.assign(new Error('Path escapes the workspace root'), { code: 400 });
  }
  return p;
}

function relOf(abs) { return path.relative(ROOT, abs).split(path.sep).join('/'); }

async function uniqueName(dir, name) {
  const ext = path.extname(name); const base = name.slice(0, name.length - ext.length);
  let candidate = name; let i = 1;
  while (true) {
    try { await fsp.access(path.join(dir, candidate)); candidate = `${base} (${i})${ext}`; i++; }
    catch { return candidate; }
  }
}

async function addRecent(action, absPath) {
  try {
    let list = [];
    try { list = JSON.parse(await fsp.readFile(RECENT, 'utf8')); } catch {}
    const rel = relOf(absPath);
    list = list.filter(e => e.path !== rel);
    list.unshift({ path: rel, action, at: Date.now() });
    list = list.slice(0, 60);
    await fsp.writeFile(RECENT, JSON.stringify(list));
  } catch {}
}

const BLOCKED_EXT = new Set(['.exe', '.msi', '.jar', '.bat', '.cmd', '.com', '.scr', '.ps1', '.pem', '.key', '.env']);
function sniffBlocked(buf, name) {
  const ext = path.extname(name).toLowerCase();
  if (BLOCKED_EXT.has(ext) || name === '.env' || /^id_(rsa|ed25519|ecdsa)/.test(name)) return 'Blocked file type';
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return 'Windows executable content';
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return 'ELF executable content';
  if (buf.length >= 4) {
    const m = buf.readUInt32BE(0);
    if (m === 0xfeedface || m === 0xfeedfacf || m === 0xcefaedfe || m === 0xcffaedfe || m === 0xcafebabe) return 'Mach-O executable content';
  }
  if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21) return 'Script with shebang';
  if (buf.slice(0, 256).toString('utf8').includes('-----BEGIN') && /PRIVATE KEY/.test(buf.slice(0, 256).toString('utf8'))) return 'Private key material';
  return null;
}

/* ---------- system ---------- */

function cpuSample() {
  const lines = fs.readFileSync('/proc/stat', 'utf8').split('\n').filter(l => /^cpu\d*\s/.test(l));
  return lines.map(l => {
    const parts = l.trim().split(/\s+/).slice(1).map(Number);
    const idle = parts[3] + (parts[4] || 0);
    const total = parts.reduce((a, b) => a + b, 0);
    return { idle, total };
  });
}

function cpuUsage(prev, cur) {
  return cur.map((c, i) => {
    const p = prev[i]; if (!p) return 0;
    const dt = c.total - p.total; const di = c.idle - p.idle;
    return dt > 0 ? Math.min(100, Math.max(0, (1 - di / dt) * 100)) : 0;
  });
}

function memInfo() {
  const m = {};
  for (const line of fs.readFileSync('/proc/meminfo', 'utf8').split('\n')) {
    const match = line.match(/^(\w+):\s+(\d+)/);
    if (match) m[match[1]] = Number(match[2]) * 1024;
  }
  return {
    total: m.MemTotal || 0,
    free: m.MemFree || 0,
    available: m.MemAvailable || 0,
    used: (m.MemTotal || 0) - (m.MemAvailable || 0),
    cached: (m.Cached || 0) + (m.Buffers || 0),
    swapTotal: m.SwapTotal || 0,
    swapFree: m.SwapFree || 0,
  };
}

function diskInfo() {
  const s = fs.statfsSync(ROOT);
  const total = s.blocks * s.bsize;
  const free = s.bavail * s.bsize;
  return { total, free, used: total - free };
}

async function systemPayload() {
  const a = cpuSample();
  await new Promise(r => setTimeout(r, 130));
  const b = cpuSample();
  const per = cpuUsage(a, b);
  const cores = os.cpus();
  return {
    cpu: { usage: per.length ? Math.round(per.slice(1).reduce((x, y) => x + y, 0) / Math.max(1, per.length - 1)) : 0, perCore: per.slice(1).map(v => Math.round(v)), model: cores[0] ? cores[0].model : '', count: cores.length },
    mem: memInfo(),
    disk: diskInfo(),
    uptime: os.uptime(),
    load: os.loadavg(),
    host: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    node: process.version,
    now: Date.now(),
  };
}

/* ---------- static ---------- */

async function serveStatic(req, res, urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p === '/') p = '/index.html';
  const abs = path.join(PUBLIC, path.normalize(p));
  if (!abs.startsWith(PUBLIC)) return fail(res, 403, 'Forbidden');
  let st;
  try { st = await fsp.stat(abs); } catch { return fail(res, 404, 'Not found'); }
  if (st.isDirectory()) return serveStatic(req, res, path.posix.join(p, 'index.html'));
  const ext = path.extname(abs).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': ext === '.html' ? 'no-store' : 'max-age=3600' });
  fs.createReadStream(abs).pipe(res);
}

/* ---------- api ---------- */

async function handleApi(req, res, url) {
  const p = url.pathname;
  const q = url.searchParams;

  if (p === '/api/bootstrap' && req.method === 'GET') {
    return json(res, 200, {
      root: ROOT, user: os.userInfo().username, host: os.hostname(),
      platform: `${os.type()} ${os.release()}`, arch: os.arch(),
      disk: diskInfo(), node: process.version,
    });
  }

  if (p === '/api/system' && req.method === 'GET') return json(res, 200, await systemPayload());

  if (p === '/api/fs/list' && req.method === 'GET') {
    const abs = resolveSafe(q.get('path'));
    const entries = [];
    const dirents = await fsp.readdir(abs, { withFileTypes: true });
    for (const d of dirents) {
      const full = path.join(abs, d.name);
      let size = null, mtime = null, type = d.isDirectory() ? 'dir' : 'file';
      try { const st = await fsp.lstat(full); size = st.size; mtime = st.mtimeMs; if (st.isSymbolicLink()) type = 'link'; } catch {}
      entries.push({ name: d.name, type, size, mtime, ext: path.extname(d.name).slice(1).toLowerCase() });
    }
    entries.sort((a, b) => (a.type === 'dir' ? 0 : 1) - (b.type === 'dir' ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    const rel = relOf(abs);
    const parent = rel === '' ? null : path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
    return json(res, 200, { path: rel, parent, entries });
  }

  if (p === '/api/fs/find' && req.method === 'GET') {
    const abs = resolveSafe(q.get('path'));
    const query = String(q.get('q') || '').toLowerCase();
    const MAX = 300;
    const entries = [];
    async function walk(dir, depth) {
      if (entries.length >= MAX || depth > 8) return;
      let dirents = [];
      try { dirents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const d of dirents) {
        if (entries.length >= MAX) return;
        if (d.name === '.git') continue;
        const full = path.join(dir, d.name);
        if (query && d.name.toLowerCase().includes(query)) {
          let size = null, mtime = null;
          try { const st = await fsp.lstat(full); size = st.size; mtime = st.mtimeMs; } catch {}
          entries.push({ name: d.name, type: d.isDirectory() ? 'dir' : 'file', size, mtime, ext: path.extname(d.name).slice(1).toLowerCase(), path: relOf(full) });
        }
        if (d.isDirectory()) await walk(full, depth + 1);
      }
    }
    if (query) await walk(abs, 0);
    return json(res, 200, { path: relOf(abs), entries, capped: entries.length >= MAX });
  }

  if (p === '/api/fs/stat' && req.method === 'GET') {
    const abs = resolveSafe(q.get('path'));
    const st = await fsp.stat(abs);
    return json(res, 200, { path: relOf(abs), size: st.size, mtime: st.mtimeMs, type: st.isDirectory() ? 'dir' : 'file' });
  }

  if (p === '/api/fs/read' && req.method === 'GET') {
    const abs = resolveSafe(q.get('path'));
    const st = await fsp.stat(abs);
    if (st.isDirectory()) return fail(res, 400, 'Is a directory');
    const size = st.size;
    const fd = await fsp.open(abs, 'r');
    try {
      const len = Math.min(size, MAX_TEXT);
      const buf = Buffer.alloc(len);
      await fd.read(buf, 0, len, 0);
      if (buf.includes(0)) return fail(res, 415, 'Binary file');
      return json(res, 200, { path: relOf(abs), content: buf.toString('utf8'), size, mtime: st.mtimeMs, truncated: size > MAX_TEXT });
    } finally { await fd.close(); }
  }

  if (p === '/api/fs/download' && req.method === 'GET') {
    const abs = resolveSafe(q.get('path'));
    const st = await fsp.stat(abs);
    if (st.isDirectory()) return fail(res, 400, 'Is a directory');
    const inline = q.get('inline') === '1';
    const ext = path.extname(abs).toLowerCase();
    const type = inline ? (MIME[ext] || 'application/octet-stream') : 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': st.size,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(path.basename(abs))}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(abs).pipe(res);
    return;
  }

  if (p === '/api/fs/write' && req.method === 'PUT') {
    const body = await readJson(req);
    const abs = resolveSafe(body.path);
    let st = null;
    try { st = await fsp.stat(abs); } catch {}
    if (st && body.baseMtime && Math.abs(st.mtimeMs - body.baseMtime) > 1) {
      return json(res, 409, { error: 'File changed on disk since it was opened', mtime: st.mtimeMs });
    }
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, String(body.content ?? ''), 'utf8');
    const nst = await fsp.stat(abs);
    audit('write', relOf(abs), 'ok');
    addRecent('edited', abs);
    return json(res, 200, { path: relOf(abs), mtime: nst.mtimeMs, size: nst.size });
  }

  if (p === '/api/fs/mkdir' && req.method === 'POST') {
    const body = await readJson(req);
    const abs = resolveSafe(body.path);
    await fsp.mkdir(abs, { recursive: false });
    audit('mkdir', relOf(abs), 'ok');
    return json(res, 200, { path: relOf(abs) });
  }

  if (p === '/api/fs/rename' && req.method === 'POST') {
    const body = await readJson(req);
    const abs = resolveSafe(body.path);
    const name = String(body.name || '').trim();
    if (!name || /[\/\\\0]/.test(name)) return fail(res, 400, 'Invalid name');
    const dest = path.join(path.dirname(abs), name);
    if (!dest.startsWith(ROOT)) return fail(res, 400, 'Invalid destination');
    await fsp.access(dest).then(() => { throw Object.assign(new Error('An item with that name already exists'), { code: 409 }); }).catch(e => { if (e.code !== 'ENOENT') throw e; });
    await fsp.rename(abs, dest);
    audit('rename', `${relOf(abs)} -> ${relOf(dest)}`, 'ok');
    return json(res, 200, { path: relOf(dest) });
  }

  if (p === '/api/fs/op' && req.method === 'POST') {
    const body = await readJson(req);
    const destDir = resolveSafe(body.dest);
    const results = [];
    for (const rel of body.paths || []) {
      const src = resolveSafe(rel);
      if (body.op === 'move' && (destDir === src || destDir.startsWith(src + path.sep))) {
        results.push({ path: rel, error: 'Cannot move a folder into itself' }); continue;
      }
      const name = await uniqueName(destDir, path.basename(src));
      const dest = path.join(destDir, name);
      try {
        if (body.op === 'copy') await fsp.cp(src, dest, { recursive: true, errorOnExist: true });
        else await fsp.rename(src, dest);
        audit(body.op, `${rel} -> ${relOf(dest)}`, 'ok');
        results.push({ path: relOf(dest) });
      } catch (e) { results.push({ path: rel, error: e.message }); }
    }
    return json(res, 200, { results });
  }

  if (p === '/api/fs/trash' && req.method === 'POST') {
    const body = await readJson(req);
    let meta = [];
    try { meta = JSON.parse(await fsp.readFile(TRASH_META, 'utf8')); } catch {}
    const out = [];
    for (const rel of body.paths || []) {
      const abs = resolveSafe(rel);
      try {
        const st = await fsp.lstat(abs);
        const id = crypto.randomBytes(6).toString('hex');
        const dir = path.join(TRASH, id);
        await fsp.mkdir(dir, { recursive: true });
        await fsp.rename(abs, path.join(dir, path.basename(abs)));
        meta.push({ id, name: path.basename(abs), original: rel, size: st.size, mtime: st.mtimeMs, trashedAt: Date.now(), isDir: st.isDirectory() });
        audit('trash', rel, 'ok');
        out.push({ path: rel, id });
      } catch (e) { out.push({ path: rel, error: e.message }); }
    }
    await fsp.writeFile(TRASH_META, JSON.stringify(meta));
    return json(res, 200, { results: out });
  }

  if (p === '/api/trash' && req.method === 'GET') {
    let meta = [];
    try { meta = JSON.parse(await fsp.readFile(TRASH_META, 'utf8')); } catch {}
    return json(res, 200, { items: meta });
  }

  if (p === '/api/trash/restore' && req.method === 'POST') {
    const body = await readJson(req);
    let meta = [];
    try { meta = JSON.parse(await fsp.readFile(TRASH_META, 'utf8')); } catch {}
    const ids = new Set(body.ids || []);
    const keep = []; const restored = [];
    for (const item of meta) {
      if (!ids.has(item.id)) { keep.push(item); continue; }
      const from = path.join(TRASH, item.id, item.name);
      const targetDir = path.dirname(resolveSafe(item.original));
      try {
        await fsp.mkdir(targetDir, { recursive: true });
        const name = await uniqueName(targetDir, path.basename(item.original));
        await fsp.rename(from, path.join(targetDir, name));
        await fsp.rm(path.join(TRASH, item.id), { recursive: true, force: true });
        audit('restore', item.original, 'ok');
        restored.push({ id: item.id, path: relOf(path.join(targetDir, name)) });
      } catch (e) { keep.push(item); restored.push({ id: item.id, error: e.message }); }
    }
    await fsp.writeFile(TRASH_META, JSON.stringify(keep));
    return json(res, 200, { results: restored });
  }

  if (p === '/api/trash/delete' && req.method === 'POST') {
    const body = await readJson(req);
    let meta = [];
    try { meta = JSON.parse(await fsp.readFile(TRASH_META, 'utf8')); } catch {}
    const ids = new Set(body.ids || []);
    const keep = [];
    for (const item of meta) {
      if (!ids.has(item.id)) { keep.push(item); continue; }
      await fsp.rm(path.join(TRASH, item.id), { recursive: true, force: true });
      audit('delete-forever', item.original, 'ok');
    }
    await fsp.writeFile(TRASH_META, JSON.stringify(keep));
    return json(res, 200, { ok: true });
  }

  if (p === '/api/fs/upload' && req.method === 'PUT') {
    const dirAbs = resolveSafe(q.get('path'));
    const name = path.basename(String(q.get('name') || 'upload'));
    if (!name || /[\/\\\0]/.test(name)) return fail(res, 400, 'Invalid file name');
    const tmp = path.join(DATA, `upload-${crypto.randomBytes(6).toString('hex')}.part`);
    let size = 0; let blocked = null;
    const ws = fs.createWriteStream(tmp);
    try {
      await new Promise((resolve, reject) => {
        req.on('data', c => {
          size += c.length;
          if (size > MAX_UPLOAD) return reject(Object.assign(new Error('File exceeds the upload limit'), { code: 413 }));
        });
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });
      const head = Buffer.alloc(Math.min(4096, size));
      const fd = await fsp.open(tmp, 'r');
      await fd.read(head, 0, head.length, 0); await fd.close();
      blocked = sniffBlocked(head, name);
      if (blocked) throw Object.assign(new Error(`Upload refused: ${blocked}`), { code: 415 });
      await fsp.mkdir(dirAbs, { recursive: true });
      const finalName = await uniqueName(dirAbs, name);
      const dest = path.join(dirAbs, finalName);
      await fsp.rename(tmp, dest);
      audit('upload', relOf(dest), 'ok');
      addRecent('uploaded', dest);
      return json(res, 200, { path: relOf(dest), size });
    } catch (e) {
      ws.destroy();
      await fsp.rm(tmp, { force: true });
      return fail(res, e.code || 500, e.message);
    }
  }

  if (p === '/api/term/caps' && req.method === 'GET') return json(res, 200, { mode: 'ws' });

  if (p === '/api/caps' && req.method === 'GET') return json(res, 200, { terminal: 'ws', chunked_upload: false });

  if (p === '/api/opencode' && req.method === 'GET') {
    // `opencode pair` prints a single-use link (5 min) that authenticates this browser session.
    const url = await new Promise(resolve => {
      execFile('opencode', ['pair'], { timeout: 6000 }, (err, stdout, stderr) => {
        const found = `${stdout || ''}\n${stderr || ''}`.match(/https?:\/\/[^\s]+/);
        resolve(found ? found[0] : null);
      });
    });
    return json(res, 200, { url });
  }

  if (p === '/api/recent' && req.method === 'GET') {
    let list = [];
    try { list = JSON.parse(await fsp.readFile(RECENT, 'utf8')); } catch {}
    return json(res, 200, { items: list });
  }

  if (p === '/api/audit' && req.method === 'GET') {
    let lines = [];
    try { lines = (await fsp.readFile(AUDIT, 'utf8')).trim().split('\n').slice(-200).reverse(); } catch {}
    return json(res, 200, { lines });
  }

  return fail(res, 404, 'Unknown API route');
}

/* ---------- server ---------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  // Local only: refuse cross-origin browser requests (a hostile page could otherwise reach 127.0.0.1).
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return fail(res, 403, 'Cross-origin request refused');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return await serveStatic(req, res, url.pathname);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    return fail(res, e.code || 500, e.message || 'Server error');
  }
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) { socket.destroy(); return; }
  if (url.pathname !== '/ws/terminal') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

wss.on('connection', ws => {
  const shell = process.env.SHELL || (process.platform === 'win32' ? (process.env.COMSPEC || 'cmd.exe') : '/bin/bash');
  const send = obj => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj)); };

  if (!pty) {
    // Fallback when the native PTY module is not available (e.g. a cross-built package).
    const child = spawnChild(shell, [], { cwd: ROOT, env: { ...process.env, TERM: 'xterm-256color' } });
    child.stdout.on('data', d => send({ type: 'output', data: d.toString('utf8') }));
    child.stderr.on('data', d => send({ type: 'output', data: d.toString('utf8') }));
    child.on('exit', () => { send({ type: 'exit' }); ws.close(); });
    ws.on('message', raw => {
      try { const msg = JSON.parse(raw.toString()); if (msg.type === 'input') child.stdin.write(msg.data); } catch {}
    });
    ws.on('close', () => { try { child.kill(); } catch {} });
    send({ type: 'output', data: `\x1b[33mNote: running in pipe mode (no PTY). Interactive programs may not work.\x1b[0m\r\n` });
    return;
  }

  const term = pty.spawn(shell, ['-i'], {
    name: 'xterm-256color', cols: 100, rows: 30, cwd: ROOT,
    env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
  });
  term.onData(data => send({ type: 'output', data }));
  term.onExit(() => { send({ type: 'exit' }); ws.close(); });
  ws.on('message', raw => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'input') term.write(msg.data);
      else if (msg.type === 'resize' && msg.cols > 0 && msg.rows > 0) term.resize(Math.min(500, msg.cols), Math.min(200, msg.rows));
    } catch {}
  });
  ws.on('close', () => { try { term.kill(); } catch {} });
});

function startServer({ port = PORT } = {}) {
  return new Promise((resolve, reject) => {
    server.listen(port, HOST, () => {
      const actual = server.address().port;
      console.log(`OpenCode OS running at http://${HOST}:${actual}`);
      console.log(`Workspace root: ${ROOT}`);
      resolve({ server, port: actual });
    });
    server.on('error', reject);
  });
}

if (require.main === module) startServer();
module.exports = { startServer };

/* DOM helpers, custom controls, dialogs, menus, toasts, formatting. */

import { glyph, glyphIcon } from './icons.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && k !== 'style') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtBytes(n) {
  if (n == null || Number.isNaN(n)) return '--';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n; let i = -1;
  do { v /= 1024; i++; } while (v >= 1024 && i < units.length - 1);
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

export const fmtDate = ms => ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '--';

export function timeAgo(ms) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.round(hr / 24)}d ago`;
}

export function fmtDuration(sec) {
  const d = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const min = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${hrs}h ${min}m`;
  if (hrs > 0) return `${hrs}h ${min}m`;
  return `${min}m`;
}

export function basename(p) { return String(p).split('/').filter(Boolean).pop() || '/'; }
export function dirname(p) {
  const parts = String(p).split('/').filter(Boolean);
  parts.pop();
  return parts.join('/');
}
export function joinPath(...parts) { return parts.filter(Boolean).join('/'); }

export function extOf(name) {
  const m = String(name).match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toLowerCase() : '';
}

const KIND_MAP = {
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico'],
  video: ['mp4', 'webm', 'mov', 'mkv', 'ogv'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'],
  pdf: ['pdf'],
  archive: ['zip', 'tar', 'gz', 'tgz', '7z', 'rar', 'xz', 'bz2'],
  md: ['md', 'markdown'],
  code: ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'html', 'css', 'scss', 'py', 'rb', 'go', 'rs', 'c', 'h', 'cpp', 'hpp', 'java', 'kt', 'sh', 'bash', 'zsh', 'toml', 'yml', 'yaml', 'xml', 'sql', 'php', 'lua', 'vue', 'svelte', 'ini', 'cfg', 'conf', 'rs'],
  text: ['txt', 'log', 'csv', 'tsv', 'env', 'gitignore', 'license', 'readme'],
};

export function fileKind(entry) {
  const ext = typeof entry === 'string' ? extOf(entry) : (entry.ext || extOf(entry.name));
  if (!ext) return 'other';
  for (const [kind, exts] of Object.entries(KIND_MAP)) if (exts.includes(ext)) return kind;
  return 'other';
}

export function fileGlyph(entry) {
  if (entry.type === 'dir') return 'folder';
  const kind = fileKind(entry);
  return { image: 'image', video: 'video', audio: 'audio', pdf: 'pdf', archive: 'archive', code: 'code', md: 'file', text: 'file' }[kind] || 'file';
}

export const isTextual = entry => ['code', 'text', 'md'].includes(fileKind(entry)) || !extOf(entry.name || '');

/* ---------------- toasts ---------------- */

let toastLayer;
export function toast(message, { error = false, timeout = 3400 } = {}) {
  toastLayer = toastLayer || document.getElementById('toast-layer');
  const el = h('div', { class: `toast${error ? ' error' : ''}` }, h('span', { class: 'toast-dot' }), h('span', {}, message));
  toastLayer.append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, timeout);
}

/* ---------------- context menu ---------------- */

let closeMenu = null;
export function contextMenu(items, x, y) {
  closeMenu?.();
  const menu = document.getElementById('context-menu');
  menu.innerHTML = '';
  for (const item of items) {
    if (!item) continue;
    if (item === 'sep') { menu.append(h('div', { class: 'menu-sep' })); continue; }
    if (item.group) { menu.append(h('div', { class: 'menu-label' }, item.group)); continue; }
    const btn = h('button', { class: `menu-item${item.danger ? ' danger' : ''}`, role: 'menuitem' },
      item.icon ? h('span', { class: 'icon', html: glyph(item.icon) }) : null,
      h('span', {}, item.label),
      item.kbd ? h('kbd', {}, item.kbd) : null,
    );
    btn.addEventListener('click', () => { hide(); item.action?.(); });
    menu.append(btn);
  }
  menu.hidden = false;
  const pad = 8;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, innerWidth - rect.width - pad)}px`;
  menu.style.top = `${Math.min(y, innerHeight - rect.height - pad)}px`;
  const hide = () => { menu.hidden = true; document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey, true); closeMenu = null; };
  const onDown = e => { if (!menu.contains(e.target)) hide(); };
  const onKey = e => { if (e.key === 'Escape') hide(); };
  setTimeout(() => { document.addEventListener('pointerdown', onDown, true); document.addEventListener('keydown', onKey, true); }, 0);
  closeMenu = hide;
  return hide;
}

/* ---------------- dialogs ---------------- */

export function dialog({ title, message, fields = [], buttons = [{ label: 'OK', primary: true }], wide = false }) {
  return new Promise(resolve => {
    const layer = document.getElementById('dialog-layer');
    const backdrop = h('div', { class: 'dialog-backdrop' });
    const box = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: wide ? 'width:min(34rem,100%)' : null });
    box.append(h('h3', {}, title));
    if (message) box.append(h('p', {}, message));
    const inputs = [];
    for (const f of fields) {
      const input = h('input', { type: f.type || 'text', value: f.value ?? '', placeholder: f.placeholder || '', spellcheck: false });
      inputs.push({ ...f, input });
      box.append(h('div', { class: 'dialog-field' }, input));
    }
    const actions = h('div', { class: 'dialog-actions' });
    const close = value => { backdrop.remove(); resolve(value); };
    buttons.forEach((b, i) => {
      const btn = h('button', { class: `btn${b.primary ? ' primary' : ''}${b.danger ? ' danger' : ''}` }, b.label);
      btn.addEventListener('click', () => close({ button: b.label, index: i, values: inputs.map(f => f.input.value) }));
      actions.append(btn);
    });
    box.append(actions);
    backdrop.append(box);
    backdrop.addEventListener('pointerdown', e => { if (e.target === backdrop) close(null); });
    backdrop.addEventListener('keydown', e => {
      if (e.key === 'Escape') close(null);
      if (e.key === 'Enter') { const primary = buttons.findIndex(b => b.primary); close({ button: buttons[Math.max(0, primary)].label, index: Math.max(0, primary), values: inputs.map(f => f.input.value) }); }
    });
    layer.append(backdrop);
    (inputs[0]?.input || box.querySelector('button')).focus();
    inputs[0]?.input.select?.();
  });
}

export async function confirmDialog(title, message, { danger = false, okLabel = 'Confirm' } = {}) {
  const r = await dialog({ title, message, buttons: [{ label: 'Cancel' }, { label: okLabel, primary: !danger, danger }] });
  return r && r.index === 1;
}

export async function promptDialog(title, { value = '', placeholder = '', message = '', okLabel = 'Save' } = {}) {
  const r = await dialog({ title, message, fields: [{ value, placeholder }], buttons: [{ label: 'Cancel' }, { label: okLabel, primary: true }] });
  return r && r.index === 1 ? r.values[0].trim() : null;
}

/* ---------------- custom controls ---------------- */

export function switchControl(checked, onChange, label = '') {
  const btn = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!checked), 'aria-label': label });
  btn.addEventListener('click', () => {
    const next = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(next));
    onChange(next);
  });
  return btn;
}

export function rangeControl({ min = 0, max = 100, step = 1, value, onInput, label = '' }) {
  const input = h('input', { class: 'range', type: 'range', min, max, step, value, 'aria-label': label });
  const paint = () => input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
  paint();
  input.addEventListener('input', () => { paint(); onInput?.(Number(input.value)); });
  return input;
}

export function segmented(options, active, onPick) {
  const wrap = h('div', { class: 'segmented', role: 'tablist' });
  for (const opt of options) {
    const b = h('button', { class: opt === active ? 'active' : '', role: 'tab', 'aria-selected': String(opt === active) }, opt);
    b.addEventListener('click', () => {
      wrap.querySelectorAll('button').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', String(x === b)); });
      onPick?.(opt);
    });
    wrap.append(b);
  }
  return wrap;
}

export function selectControl(options, value, onPick, { label = '' } = {}) {
  const btn = h('button', { class: 'select', 'aria-label': label, 'aria-haspopup': 'menu' });
  let current = value;
  const render = () => { btn.textContent = options.find(o => o.value === current)?.label || String(current); };
  render();
  btn.addEventListener('click', () => {
    const rect = btn.getBoundingClientRect();
    contextMenu(options.map(o => ({ label: o.label, action: () => { current = o.value; render(); onPick?.(o.value); } })), rect.left, rect.bottom + 4);
  });
  return btn;
}

/* ---------------- safe markdown ---------------- */

export function renderMarkdown(src) {
  const lines = String(src).split('\n');
  let out = '';
  let inCode = false; let codeBuf = [];
  let list = null;
  const closeList = () => { if (list) { out += `</${list}>`; list = null; } };
  const inline = s => escapeHtml(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) { out += `<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`; codeBuf = []; inCode = false; }
      else { closeList(); inCode = true; }
      continue;
    }
    if (inCode) { codeBuf.push(line); continue; }
    const hd = line.match(/^(#{1,3})\s+(.*)/);
    if (hd) { closeList(); out += `<h${hd[1].length}>${inline(hd[2])}</h${hd[1].length}>`; continue; }
    const li = line.match(/^\s*[-*]\s+(.*)/);
    if (li) {
      if (list !== 'ul') { closeList(); out += '<ul>'; list = 'ul'; }
      out += `<li>${inline(li[1])}</li>`; continue;
    }
    const oli = line.match(/^\s*\d+\.\s+(.*)/);
    if (oli) {
      if (list !== 'ol') { closeList(); out += '<ol>'; list = 'ol'; }
      out += `<li>${inline(oli[1])}</li>`; continue;
    }
    closeList();
    if (line.trim() === '') out += '';
    else if (line.startsWith('> ')) out += `<blockquote>${inline(line.slice(2))}</blockquote>`;
    else out += `<p>${inline(line)}</p>`;
  }
  if (inCode) out += `<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`;
  closeList();
  return out;
}

export function iconEl(name, cls = 'icon') {
  return h('span', { class: cls, html: glyph(name) });
}

export { glyph, glyphIcon };

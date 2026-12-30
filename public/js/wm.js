/* Window manager: draggable, resizable, stacking windows with dock sync. */

import { h } from './ui.js';
import { appIcon } from './icons.js';
import { savedGeometry, saveGeometry, settings } from './state.js';

const MOBILE = () => innerWidth <= 720;
let zTop = 10;
const wins = new Map();
let seq = 0;
export const wmEvents = new EventTarget();
const emit = () => wmEvents.dispatchEvent(new Event('change'));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function desktopArea() {
  const dock = document.getElementById('dock');
  const dockH = dock ? dock.getBoundingClientRect().height + 16 : 80;
  if (settings.dockPosition === 'top') return { x: 0, y: dockH, w: innerWidth, h: innerHeight - dockH };
  return { x: 0, y: 0, w: innerWidth, h: innerHeight - dockH };
}

export function openWindow(opts) {
  const {
    appId, title, icon = 'about', width = 900, height = 600,
    minWidth = 340, minHeight = 240, content, onClose, singleton = false, onFocus,
  } = opts;

  if (singleton) {
    const existing = [...wins.values()].find(w => w.appId === appId);
    if (existing) { existing.unminimize(); existing.focus(); return existing; }
  }

  const area = desktopArea();
  const id = `win-${++seq}`;
  const tpl = document.getElementById('tpl-window').content.firstElementChild.cloneNode(true);
  const el = tpl;
  el.dataset.id = id;
  el.querySelector('.win-icon').innerHTML = appIcon(icon);
  el.querySelector('.win-name').textContent = title;
  const body = el.querySelector('.win-body');

  const geo = savedGeometry(appId);
  const w = Math.min(width, area.w - 16);
  const hgt = Math.min(height, area.h - 16);
  let rect = geo
    ? { x: clamp(geo.x, 8, Math.max(8, innerWidth - 120)), y: clamp(geo.y, 8, Math.max(8, innerHeight - 60)), w: Math.min(geo.w, innerWidth - 16), h: Math.min(geo.h, innerHeight - 16) }
    : {
        x: Math.round(area.x + (area.w - w) / 2) + (wins.size % 5) * 26,
        y: Math.round(area.y + Math.max(8, (area.h - hgt) / 2) - (wins.size % 5) * 22),
        w, h: hgt,
      };
  rect.x = clamp(rect.x, 8, Math.max(8, innerWidth - rect.w - 8));
  rect.y = clamp(rect.y, 8, Math.max(8, innerHeight - rect.h - 8));

  const win = {
    id, appId, el, body, title, icon,
    x: rect.x, y: rect.y, w: rect.w, h: rect.h,
    maximized: !!(geo && geo.maximized), minimized: false, focused: false, closed: false,
    onClose: null, onFocus: null,
    focus() { focusWin(win); },
    minimize() { win.minimized = true; el.classList.add('minimized'); win.focused = false; el.classList.remove('focused'); emit(); },
    unminimize() { win.minimized = false; el.classList.remove('minimized'); },
    toggleMax() { toggleMaximize(win); },
    close() { closeWin(win); },
    setTitle(t) { win.title = t; el.querySelector('.win-name').textContent = t; },
    setExtra(node) { const extra = el.querySelector('.win-extra'); extra.innerHTML = ''; if (node) extra.append(node); },
  };
  win.onClose = onClose;
  win.onFocus = onFocus;

  wins.set(id, win);
  layer().append(el);
  if (content) body.append(content);
  applyRect(win);
  if (win.maximized) maximize(win, true);
  el.classList.add('opening');
  setTimeout(() => el.classList.remove('opening'), 250);

  focusWin(win);
  el.querySelector('.dot-close').addEventListener('click', e => { e.stopPropagation(); closeWin(win); });
  el.querySelector('.dot-min').addEventListener('click', e => { e.stopPropagation(); win.minimize(); });
  el.querySelector('.dot-max').addEventListener('click', e => { e.stopPropagation(); toggleMaximize(win); });
  el.addEventListener('pointerdown', () => focusWin(win), true);

  const bar = el.querySelector('.win-titlebar');
  bar.addEventListener('pointerdown', e => startDrag(win, e));
  bar.addEventListener('dblclick', e => { if (!e.target.closest('button')) toggleMaximize(win); });
  el.querySelectorAll('.win-resize i').forEach(handle => {
    handle.addEventListener('pointerdown', e => startResize(win, e, handle.dataset.dir));
  });

  emit();
  return win;
}

export function getWindows() { return [...wins.values()]; }
export function findWindow(appId) { return [...wins.values()].find(w => w.appId === appId) || null; }

function layer() { return document.getElementById('windows'); }

function applyRect(win) {
  if (MOBILE()) {
    win.el.style.left = '0px'; win.el.style.top = '0px';
    win.el.style.width = '100%'; win.el.style.height = '100%';
    return;
  }
  win.el.style.left = `${win.x}px`;
  win.el.style.top = `${win.y}px`;
  win.el.style.width = `${win.w}px`;
  win.el.style.height = `${win.h}px`;
}

function focusWin(win) {
  if (win.closed) return;
  win.unminimize();
  for (const other of wins.values()) {
    other.focused = false;
    other.el.classList.remove('focused');
  }
  win.focused = true;
  win.el.classList.add('focused');
  win.el.style.zIndex = String(++zTop);
  win.onFocus?.();
  emit();
}

function persist(win) {
  if (win.maximized) return;
  saveGeometry(win.appId, { x: win.x, y: win.y, w: win.w, h: win.h, maximized: false });
}

function closeWin(win) {
  if (win.closed) return;
  const ok = win.onClose ? win.onClose(win) !== false : true;
  if (!ok) return;
  win.closed = true;
  win.el.classList.add('closing');
  setTimeout(() => { win.el.remove(); wins.delete(win.id); emit(); }, 150);
  emit();
}

function maximize(win, on) {
  const area = desktopArea();
  if (on) {
    if (!win.maximized) win.prev = { x: win.x, y: win.y, w: win.w, h: win.h };
    win.maximized = true;
    win.el.classList.add('maximized');
    win.x = 0; win.y = 0; win.w = area.w; win.h = area.h;
    applyRect(win);
    saveGeometry(win.appId, { ...win.prev, maximized: true });
  } else {
    win.maximized = false;
    win.el.classList.remove('maximized');
    if (win.prev) Object.assign(win, win.prev);
    applyRect(win);
    persist(win);
  }
}

function toggleMaximize(win) {
  if (MOBILE()) return;
  maximize(win, !win.maximized);
}

function startDrag(win, e) {
  if (MOBILE() || win.maximized || e.button !== 0 || e.target.closest('button')) return;
  const bar = e.currentTarget;
  bar.setPointerCapture(e.pointerId);
  const start = { x: e.clientX, y: e.clientY, left: win.x, top: win.y };
  const move = ev => {
    win.x = clamp(start.left + ev.clientX - start.x, -win.w + 120, innerWidth - 120);
    win.y = clamp(start.top + ev.clientY - start.y, 0, innerHeight - 48);
    applyRect(win);
  };
  const up = () => {
    bar.removeEventListener('pointermove', move);
    bar.removeEventListener('pointerup', up);
    bar.removeEventListener('pointercancel', up);
    persist(win);
  };
  bar.addEventListener('pointermove', move);
  bar.addEventListener('pointerup', up);
  bar.addEventListener('pointercancel', up);
}

function startResize(win, e, dir) {
  if (MOBILE() || win.maximized || e.button !== 0) return;
  e.preventDefault();
  const handle = e.currentTarget;
  handle.setPointerCapture(e.pointerId);
  const start = { x: e.clientX, y: e.clientY, left: win.x, top: win.y, w: win.w, h: win.h };
  const minW = 340; const minH = 240;
  const move = ev => {
    const dx = ev.clientX - start.x; const dy = ev.clientY - start.y;
    if (dir.includes('e')) win.w = clamp(start.w + dx, minW, innerWidth - win.x - 4);
    if (dir.includes('s')) win.h = clamp(start.h + dy, minH, innerHeight - win.y - 4);
    if (dir.includes('w')) {
      const nw = clamp(start.w - dx, minW, start.left + start.w - 4);
      win.x = start.left + (start.w - nw); win.w = nw;
    }
    if (dir.includes('n')) {
      const nh = clamp(start.h - dy, minH, start.top + start.h - 4);
      win.y = start.top + (start.h - nh); win.h = nh;
    }
    applyRect(win);
  };
  const up = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', up);
    persist(win);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
}

addEventListener('resize', () => {
  for (const win of wins.values()) {
    if (win.maximized) { const area = desktopArea(); win.w = area.w; win.h = area.h; }
    win.x = clamp(win.x, -win.w + 120, innerWidth - 120);
    win.y = clamp(win.y, 0, Math.max(0, innerHeight - 48));
    applyRect(win);
  }
});

/* Boot: registry, desktop shortcuts, dock, launcher, status widget, restore. */

import { api } from './api.js';
import { h, fmtBytes, fmtDate, iconEl, toast } from './ui.js';
import { appIcon } from './icons.js';
import {
  settings, applySettings, onSettings, savedIconPositions, saveIconPositions,
} from './state.js';
import { getWindows, findWindow, wmEvents } from './wm.js';
import { openFiles } from './apps/files.js';
import { openTerminal } from './apps/terminal.js';
import { openEditor } from './apps/editor.js';
import { openPreview } from './apps/preview.js';
import { openSystem } from './apps/system.js';
import { openSettings } from './apps/settings.js';
import { openAbout } from './apps/about.js';
import { openOpenCode } from './apps/opencode.js';

const APPS = {
  files: { name: 'Files', icon: 'files', open: opts => openFiles(opts) },
  terminal: { name: 'Terminal', icon: 'terminal', open: () => openTerminal() },
  opencode: { name: 'OpenCode', icon: 'opencode', open: () => openOpenCode() },
  editor: { name: 'Editor', icon: 'editor', open: () => openEditor() },
  preview: { name: 'Preview', icon: 'preview', open: () => openPreview({ path: '' }) },
  system: { name: 'System', icon: 'system', open: () => openSystem() },
  settings: { name: 'Settings', icon: 'settings', open: () => openSettings() },
  trash: { name: 'Trash', icon: 'trash', open: () => openFiles({ location: 'trash', singleton: true }) },
  about: { name: 'About', icon: 'about', open: () => openAbout() },
};

const OPEN_KEY = 'ocos.open.v1';

function windowsFor(appId) {
  return getWindows().filter(w => {
    if (appId === 'files') return w.appId === 'files';
    if (appId === 'trash') return w.appId === 'files-single';
    return w.appId === appId;
  });
}

export function openApp(appId, opts = {}) {
  const app = APPS[appId];
  if (!app) return;
  if (appId === 'trash') {
    const existing = findWindow('files-single');
    if (existing) { existing.focus(); return; }
  }
  return app.open(opts);
}

/* ---------------- desktop icons ---------------- */

const DESKTOP_APPS = ['files', 'terminal', 'opencode', 'editor', 'system', 'settings', 'trash', 'about'];

function buildDesktop() {
  const layer = document.getElementById('desktop-icons');
  layer.innerHTML = '';
  const positions = savedIconPositions();
  const colH = () => layer.clientHeight || innerHeight - 140;
  const slotH = 92;

  DESKTOP_APPS.forEach((id, i) => {
    const app = APPS[id];
    const btn = h('button', { class: 'desk-icon', role: 'listitem', title: `Open ${app.name}` },
      h('span', { class: 'app-icon', html: appIcon(app.icon) }),
      h('span', { class: 'desk-label' }, app.name));
    let pos = positions[id];
    if (!pos) {
      const perCol = Math.max(1, Math.floor(colH() / slotH));
      pos = { x: Math.floor(i / perCol) * 96, y: (i % perCol) * slotH };
    }
    Object.assign(btn.style, { position: 'absolute', left: `${pos.x}px`, top: `${pos.y}px` });
    layer.append(btn);

    let drag = null;
    btn.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      drag = { sx: e.clientX, sy: e.clientY, ox: parseFloat(btn.style.left), oy: parseFloat(btn.style.top), moved: false };
      btn.setPointerCapture(e.pointerId);
      layer.querySelectorAll('.desk-icon').forEach(x => x.classList.remove('selected'));
      btn.classList.add('selected');
    });
    btn.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.sx; const dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      btn.style.left = `${Math.max(0, drag.ox + dx)}px`;
      btn.style.top = `${Math.max(0, drag.oy + dy)}px`;
    });
    btn.addEventListener('pointerup', () => {
      if (drag?.moved) {
        const all = savedIconPositions();
        all[id] = { x: parseFloat(btn.style.left), y: parseFloat(btn.style.top) };
        saveIconPositions(all);
      }
      drag = null;
    });
    btn.addEventListener('dblclick', () => openApp(id));
    btn.addEventListener('contextmenu', e => {
      e.preventDefault();
      import('./ui.js').then(({ contextMenu }) => contextMenu([
        { label: `Open ${app.name}`, icon: 'external', action: () => openApp(id) },
        settings.dockPins.includes(id)
          ? { label: 'Remove from dock', icon: 'x', action: () => { settings.dockPins = settings.dockPins.filter(x => x !== id); onSettingsChange({ dockPins: settings.dockPins }); } }
          : { label: 'Pin to dock', icon: 'pin', action: () => { onSettingsChange({ dockPins: [...settings.dockPins, id] }); } },
        'sep',
        { label: 'Change wallpaper…', icon: 'palette', action: () => openSettings() },
      ], e.clientX, e.clientY));
    });
    btn.addEventListener('keydown', e => { if (e.key === 'Enter') openApp(id); });
  });

  document.getElementById('desktop').addEventListener('pointerdown', e => {
    if (!e.target.closest('.desk-icon')) layer.querySelectorAll('.desk-icon').forEach(x => x.classList.remove('selected'));
  });
}

function onSettingsChange(patch) {
  import('./state.js').then(({ saveSettings }) => saveSettings(patch));
}

/* ---------------- dock ---------------- */

function buildDock() {
  renderDock();
  wmEvents.addEventListener('change', renderDock);
  onSettings(() => { renderDock(); positionDock(); });
  positionDock();
}

function positionDock() {
  const dock = document.getElementById('dock');
  dock.classList.toggle('top', settings.dockPosition === 'top');
}

function dockItem(id) {
  const app = APPS[id];
  const running = windowsFor(id);
  const focused = running.some(w => w.focused);
  const btn = h('button', {
    class: `dock-item${running.length ? ' running' : ''}${focused ? ' focused' : ''}`,
    'aria-label': app.name, title: app.name,
  }, h('span', { class: 'app-icon', html: appIcon(app.icon) }),
     h('span', { class: 'run-dot' }),
     h('span', { class: 'dock-tip' }, app.name));
  btn.addEventListener('click', () => {
    if (running.length) {
      const top = running.sort((a, b) => Number(b.focused) - Number(a.focused))[0];
      if (top.focused) top.minimize(); else top.focus();
    } else openApp(id);
  });
  btn.addEventListener('contextmenu', e => {
    e.preventDefault();
    import('./ui.js').then(({ contextMenu }) => contextMenu([
      { label: `Open ${app.name}`, icon: 'external', action: () => openApp(id) },
      ...(running.length ? [{ label: 'Close', icon: 'x', danger: true, action: () => running.forEach(w => w.close()) }] : []),
      'sep',
      { label: settings.dockPins.includes(id) ? 'Unpin from dock' : 'Pin to dock', icon: 'pin', action: () => onSettingsChange({ dockPins: settings.dockPins.includes(id) ? settings.dockPins.filter(x => x !== id) : [...settings.dockPins, id] }) },
    ], e.clientX, e.clientY));
  });
  return btn;
}

function renderDock() {
  const dock = document.getElementById('dock');
  dock.innerHTML = '';
  const launcherBtn = h('button', { class: 'dock-item', 'aria-label': 'Launcher', title: 'Launcher' },
    h('span', { class: 'app-icon', html: appIcon('launcher') }),
    h('span', { class: 'dock-tip' }, 'Launcher'));
  launcherBtn.addEventListener('click', () => toggleLauncher());
  dock.append(launcherBtn, h('span', { class: 'dock-sep' }));

  const pinned = settings.dockPins.filter(id => APPS[id]);
  for (const id of pinned) dock.append(dockItem(id));

  const runningExtras = Object.keys(APPS).filter(id => !pinned.includes(id) && windowsFor(id).length);
  if (runningExtras.length) {
    dock.append(h('span', { class: 'dock-sep' }));
    for (const id of runningExtras) dock.append(dockItem(id));
  }
}

/* ---------------- launcher ---------------- */

let launcherOpen = false;
function buildLauncher() {
  const launcher = document.getElementById('launcher');
  const input = document.getElementById('launcher-input');
  const grid = document.getElementById('launcher-grid');
  let activeIndex = 0;

  function render(filter = '') {
    grid.innerHTML = '';
    const ids = Object.keys(APPS).filter(id => APPS[id].name.toLowerCase().includes(filter.toLowerCase()));
    activeIndex = Math.min(activeIndex, Math.max(0, ids.length - 1));
    ids.forEach((id, i) => {
      const app = APPS[id];
      const btn = h('button', { class: `launcher-app${i === activeIndex ? ' active' : ''}` },
        h('span', { class: 'app-icon', html: appIcon(app.icon) }),
        h('span', {}, app.name));
      btn.addEventListener('click', () => { close(); openApp(id); });
      btn.addEventListener('mouseenter', () => { activeIndex = i; render(input.value); });
      grid.append(btn);
    });
    if (!ids.length) grid.append(h('div', { class: 'launcher-empty' }, 'No apps match.'));
  }

  function open() {
    launcherOpen = true;
    launcher.hidden = false;
    activeIndex = 0;
    input.value = '';
    render();
    setTimeout(() => input.focus(), 30);
  }
  function close() { launcherOpen = false; launcher.hidden = true; }

  input.addEventListener('input', () => { activeIndex = 0; render(input.value); });
  input.addEventListener('keydown', e => {
    const items = [...grid.querySelectorAll('.launcher-app')];
    if (e.key === 'Escape') { close(); }
    if (e.key === 'ArrowDown') { activeIndex = Math.min(items.length - 1, activeIndex + 1); render(input.value); e.preventDefault(); }
    if (e.key === 'ArrowUp') { activeIndex = Math.max(0, activeIndex - 1); render(input.value); e.preventDefault(); }
    if (e.key === 'Enter') {
      const ids = Object.keys(APPS).filter(id => APPS[id].name.toLowerCase().includes(input.value.toLowerCase()));
      if (ids[activeIndex]) { close(); openApp(ids[activeIndex]); }
    }
  });
  launcher.addEventListener('pointerdown', e => { if (e.target === launcher) close(); });
  render();
  window.toggleLauncher = () => (launcherOpen ? close() : open());
  window.closeLauncher = close;
}

function toggleLauncher() { window.toggleLauncher?.(); }

/* ---------------- status widget ---------------- */

function buildStatus() {
  const widget = document.getElementById('status-widget');
  const clock = h('div', { class: 'status-clock' }, '--:--');
  const date = h('div', { class: 'status-date' }, '');
  const hello = h('div', { class: 'status-hello' }, '');
  const mk = (label) => ({ bar: h('i'), val: h('span', { class: 'val' }, '--') , row: null, label });
  const meters = {};
  const metersBox = h('div', { class: 'status-meters' });
  for (const key of ['Storage', 'CPU', 'RAM']) {
    const m = mk(key);
    m.row = h('div', { class: 'status-meter' }, h('span', {}, key), h('div', { class: 'bar' }, m.bar), m.val);
    meters[key] = m;
    metersBox.append(m.row);
  }
  const quick = h('div', { class: 'status-quick' },
    h('button', { class: 'btn mini-btn' }, 'Files'),
    h('button', { class: 'btn mini-btn' }, 'System'));
  quick.children[0].addEventListener('click', () => openApp('files'));
  quick.children[1].addEventListener('click', () => openApp('system'));
  widget.append(clock, date, hello, metersBox, quick);

  const hour = new Date().getHours();
  hello.textContent = hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  function tickClock() {
    const now = new Date();
    const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (clock.textContent !== time) clock.textContent = time;
    date.textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  }
  tickClock();
  setInterval(tickClock, 1000);

  async function tickStatus() {
    try {
      const s = await api.system();
      const cpuPct = s.cpu?.usage ?? null;
      const memTotal = s.mem?.total ?? s.mem_total ?? 0;
      const memAvail = s.mem?.available ?? s.mem_available ?? 0;
      const memUsed = s.mem?.used ?? Math.max(0, memTotal - memAvail);
      const memPct = memTotal ? (memUsed / memTotal) * 100 : null;
      const diskPct = s.disk?.total ? (s.disk.used / s.disk.total) * 100 : null;
      const set = (key, pct) => {
        const m = meters[key];
        if (pct == null) { m.bar.style.width = '0%'; m.val.textContent = '--'; return; }
        m.bar.style.width = `${Math.round(pct)}%`;
        m.bar.style.background = pct > 90 ? 'var(--danger)' : pct > 70 ? 'var(--warn)' : 'var(--accent)';
        m.val.textContent = `${Math.round(pct)}%`;
      };
      set('Storage', diskPct);
      set('CPU', cpuPct);
      set('RAM', memPct);
    } catch {}
  }
  tickStatus();
  setInterval(tickStatus, 30000);
}

/* ---------------- restore ---------------- */

function saveOpenApps() {
  const ids = [...new Set(getWindows().map(w => w.appId === 'files-single' ? 'trash' : w.appId))]
    .filter(id => APPS[id] && id !== 'preview');
  localStorage.setItem(OPEN_KEY, JSON.stringify(ids));
}

async function restoreApps() {
  let ids = [];
  try { ids = JSON.parse(localStorage.getItem(OPEN_KEY) || '[]'); } catch {}
  for (const id of ids) {
    try { await openApp(id); } catch (err) { console.error(err); }
  }
}

/* ---------------- boot ---------------- */

applySettings();
buildDesktop();
buildLauncher();
buildDock();
buildStatus();
wmEvents.addEventListener('change', saveOpenApps);
addEventListener('resize', () => positionDock());
applySettings();
restoreApps();

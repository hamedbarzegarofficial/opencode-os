/* Settings + layout persistence, applied live to the document. */

const SETTINGS_KEY = 'ocos.settings.v1';
const LAYOUT_KEY = 'ocos.layout.v1';
const ICONS_KEY = 'ocos.icons.v1';

export const DEFAULT_SETTINGS = {
  theme: 'auto',
  accent: '#006BFF',
  wallpaper: 'cream',
  fontScale: 1,
  animations: true,
  dockPosition: 'bottom',
  dockPins: ['files', 'terminal', 'opencode', 'editor', 'preview', 'system', 'settings'],
  vim: true,
  wordWrap: false,
  minimap: false,
  tabSize: 2,
  termFontSize: 13,
  editorFontSize: 13,
};

export const ACCENTS = ['#006BFF', '#F2A25C', '#4E9F62', '#D9544D', '#9B6BD3', '#E08BB8', '#2AA198', '#8A6E4B'];
export const WALLPAPERS = [
  ['cream', 'Muse Cream'], ['dusk', 'Dusk'], ['forest', 'Forest'],
  ['sunrise', 'Sunrise'], ['mono', 'Mono'], ['cocoa', 'Cocoa'],
];

function read(key, fallback) {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) || '{}') }; }
  catch { return fallback; }
}

export const settings = read(SETTINGS_KEY, DEFAULT_SETTINGS);
const listeners = new Set();

export function saveSettings(patch) {
  Object.assign(settings, patch);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  applySettings();
  listeners.forEach(fn => fn(settings));
}

export function onSettings(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function effectiveTheme() {
  if (settings.theme === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return settings.theme;
}

export function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = effectiveTheme();
  root.dataset.wallpaper = settings.wallpaper;
  root.dataset.animations = settings.animations ? 'on' : 'off';
  root.style.setProperty('--accent', settings.accent);
  root.style.setProperty('--font-scale', String(settings.fontScale));
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (settings.theme === 'auto') applySettings(); });

/* window geometry per app id */
export function savedGeometry(appId) {
  try { return (JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}'))[appId] || null; } catch { return null; }
}
export function saveGeometry(appId, geo) {
  try {
    const all = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}');
    all[appId] = geo;
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(all));
  } catch {}
}

export function savedIconPositions() {
  try { return JSON.parse(localStorage.getItem(ICONS_KEY) || '{}'); } catch { return {}; }
}
export function saveIconPositions(pos) {
  localStorage.setItem(ICONS_KEY, JSON.stringify(pos));
}

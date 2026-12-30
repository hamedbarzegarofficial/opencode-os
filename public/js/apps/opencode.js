/* OpenCode: the editor / web UI of the OpenCode app, embedded from the
 * local OpenCode service. */

import { api } from '../api.js';
import { h, glyph, iconEl } from '../ui.js';
import { openWindow } from '../wm.js';

export function openOpenCode() {
  const win = openWindow({
    appId: 'opencode', title: 'OpenCode', icon: 'opencode',
    width: 1080, height: 700, minWidth: 480, minHeight: 320, singleton: true,
  });

  const status = h('span', { class: 'meta-sub' }, 'Connecting to the OpenCode service…');  const refresh = h('button', { class: 'btn ghost icon-only', title: 'Reload', 'aria-label': 'Reload' }, iconEl('refresh'));
  const external = h('button', { class: 'btn ghost icon-only', title: 'Open in a browser tab', 'aria-label': 'Open in a browser tab' }, iconEl('external'));
  const toolbar = h('div', { class: 'toolbar' }, status, h('span', { class: 'spacer' }), refresh, external);
  const frameWrap = h('div', { style: 'flex:1;min-height:0;position:relative;background:var(--surface-2)' });
  const root = h('div', { class: 'app', style: 'height:100%' }, toolbar, frameWrap);
  win.body.append(root);

  let currentUrl = null;

  function showEmpty(message) {
    frameWrap.innerHTML = '';
    const retry = h('button', { class: 'btn primary' }, 'Try again');
    retry.addEventListener('click', load);
    frameWrap.append(h('div', { class: 'empty-state', style: 'height:100%' },
      h('span', { class: 'empty-icon', html: glyph('terminal') }),
      h('div', {}, message),
      h('div', { style: 'font-size:.7rem;max-width:26rem;line-height:1.6' }, 'Start it from a terminal with «opencode service start» and try again.'),
      retry));
  }

  async function load() {
    status.textContent = 'Connecting to the OpenCode service…';
    try {
      const { url } = await api.opencode();
      if (!url) { status.textContent = 'Service not running'; showEmpty('The OpenCode service is not running.'); return; }
      currentUrl = url;
      status.textContent = new URL(url).host;
      frameWrap.innerHTML = '';
      frameWrap.append(h('iframe', {
        src: url, title: 'OpenCode',
        style: 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff',
        allow: 'clipboard-read; clipboard-write; fullscreen',
      }));
    } catch (err) {
      status.textContent = 'Service unavailable';
      showEmpty(err.message);
    }
  }

  refresh.addEventListener('click', load);
  external.addEventListener('click', () => { if (currentUrl) window.open(currentUrl, '_blank', 'noopener'); });
  load();
  return win;
}

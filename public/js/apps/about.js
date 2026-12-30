/* About window. */

import { h, iconEl } from '../ui.js';
import { openWindow } from '../wm.js';
import { appIcon } from '../icons.js';

export const APP_LIST = [
  ['files', 'Files'], ['terminal', 'Terminal'], ['opencode', 'OpenCode'], ['editor', 'Editor'],
  ['preview', 'Preview'], ['system', 'System'], ['settings', 'Settings'],
  ['trash', 'Trash'], ['about', 'About'],
];

export function openAbout() {
  const win = openWindow({
    appId: 'about', title: 'About', icon: 'about',
    width: 620, height: 540, minWidth: 420, minHeight: 320, singleton: true,
  });
  const root = h('div', { class: 'about-app' });
  root.append(
    h('div', { class: 'about-hero' },
      h('span', { class: 'app-icon', html: appIcon('about') }),
      h('div', {},
        h('h1', {}, 'OpenCode OS'),
        h('div', { class: 'ver' }, 'Version 1.0.0 · built for this machine · 2026'))),
    h('div', { class: 'about-card' },
      h('strong', {}, 'A desktop-style web shell. '),
      'Files, a real terminal, an editor, previews and live system status in one space, served locally on 127.0.0.1. It looks like an operating system but is not one: it is a web page with exactly the access of the user who started it.'),
    h('div', { class: 'about-card' },
      h('strong', {}, 'What it is not: '),
      'not an OS, not remote access, not a sandbox. The terminal is your real shell, and the files are your real files.'),
    h('div', { class: 'about-card' },
      h('strong', {}, 'Inspired by '),
      'Muse OS (fuzionix/muse-os), a community project for Muse Spaces. This build is an independent adaptation and is not affiliated with Meta or Muse.'),
    h('div', { class: 'set-group', style: 'margin:0' },
      h('h3', {}, 'Registered apps'),
      h('div', { class: 'about-apps' }, ...APP_LIST.map(([id, name]) =>
        h('span', { class: 'about-app-chip' }, h('span', { class: 'app-icon', html: appIcon(id) }), name)))),
    h('div', { class: 'about-card' },
      h('strong', {}, 'Built with '),
      'Node.js, xterm.js, Monaco Editor, monaco-vim, the Geist typeface and hand-drawn SVG icons. MIT licensed.'),
  );
  win.body.append(root);
  return win;
}

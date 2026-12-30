/* Settings: appearance, editor, terminal, storage, about. */

import { api } from '../api.js';
import {
  h, fmtBytes, switchControl, rangeControl, segmented, selectControl,
  toast, iconEl, timeAgo,
} from '../ui.js';
import { openWindow } from '../wm.js';
import {
  settings, saveSettings, ACCENTS, WALLPAPERS, onSettings,
} from '../state.js';

const WP_PREVIEW = {
  cream: 'radial-gradient(75% 60% at 20% 15%, #d9e8ffaa, transparent 70%), radial-gradient(60% 50% at 85% 80%, #f8d9b5cc, transparent 72%), linear-gradient(160deg,#f8f2e6,#ede1c9)',
  dusk: 'radial-gradient(60% 50% at 80% 20%, #ffc896aa, transparent 70%), linear-gradient(160deg,#2e3457,#6a4e72 52%,#e9a178)',
  forest: 'radial-gradient(55% 45% at 20% 80%, #dcebb4aa, transparent 70%), linear-gradient(165deg,#22362b,#4a6847 55%,#c6d4a0)',
  sunrise: 'radial-gradient(60% 50% at 30% 90%, #fff0d2cc, transparent 70%), linear-gradient(165deg,#fbe3c0,#f2a25c 55%,#d9715f)',
  mono: 'linear-gradient(160deg,#efeae1,#d9d1c3 60%,#c7bdac)',
  cocoa: 'radial-gradient(60% 50% at 80% 15%, #f2a25c55, transparent 70%), radial-gradient(50% 40% at 15% 85%, #006bff40, transparent 70%), linear-gradient(160deg,#2b2119,#3a2b1f 60%,#4a3527)',
};

function row(name, desc, control) {
  return h('div', { class: 'set-row' },
    h('div', { class: 'set-info' }, h('div', { class: 'set-name' }, name), desc ? h('div', { class: 'set-desc' }, desc) : null),
    h('div', { class: 'set-control' }, control));
}

function group(title, ...rows) {
  return h('div', { class: 'set-group' }, h('h3', {}, title), ...rows);
}

export function openSettings() {
  const win = openWindow({
    appId: 'settings', title: 'Settings', icon: 'settings',
    width: 840, height: 620, minWidth: 520, minHeight: 380, singleton: true,
  });

  const rail = h('div', { class: 'settings-rail' });
  const pane = h('div', { class: 'settings-pane' });
  win.body.append(h('div', { class: 'settings-app' }, rail, pane));

  const sections = {};
  const order = [];
  function section(id, label, icon, build) {
    const btn = h('button', { class: 'rail-item' }, iconEl(icon), h('span', {}, label));
    btn.addEventListener('click', () => show(id));
    rail.append(btn);
    sections[id] = { btn, build };
    order.push(id);
  }

  let activeId = null;
  function show(id) {
    activeId = id;
    for (const [key, s] of Object.entries(sections)) s.btn.classList.toggle('active', key === id);
    pane.innerHTML = '';
    pane.append(sections[id].build());
    pane.scrollTop = 0;
  }

  /* -------- Appearance -------- */
  section('appearance', 'Appearance', 'palette', () => {
    const wrap = h('div');
    wrap.append(
      h('h2', {}, 'Appearance'),
      h('p', { class: 'pane-sub' }, 'Theme, accent, wallpaper and type size. Changes apply instantly.'),
      group('Theme',
        row('Color theme', 'Light cream, warm cocoa dark, or follow the system.', segmented(['Light', 'Dark', 'Auto'], { light: 'Light', dark: 'Dark', auto: 'Auto' }[settings.theme] || 'Auto', v => saveSettings({ theme: v.toLowerCase() }))),
      ),
      group('Accent color',
        (() => {
          const swatches = h('div', { class: 'swatches' });
          for (const color of ACCENTS) {
            const b = h('button', { class: `swatch${settings.accent.toLowerCase() === color.toLowerCase() ? ' active' : ''}`, style: `background:${color}`, title: color, 'aria-label': `Accent ${color}` });
            b.addEventListener('click', () => { saveSettings({ accent: color }); show('appearance'); });
            swatches.append(b);
          }
          const custom = h('button', { class: 'swatch', style: 'background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red)', title: 'Custom color', 'aria-label': 'Custom accent color' });
          custom.addEventListener('click', async () => {
            const r = await import('../ui.js').then(m => m.promptDialog('Custom accent', { value: settings.accent, placeholder: '#RRGGBB' }));
            if (r && /^#[0-9a-f]{6}$/i.test(r)) { saveSettings({ accent: r }); show('appearance'); }
            else if (r) toast('Use a hex color like #006BFF', { error: true });
          });
          swatches.append(custom);
          return row('Accent', 'Used for highlights, meters and focus rings.', swatches);
        })(),
      ),
      group('Wallpaper',
        (() => {
          const grid = h('div', { class: 'wallpaper-grid' });
          for (const [id, label] of WALLPAPERS) {
            const card = h('button', { class: `wallpaper-card${settings.wallpaper === id ? ' active' : ''}`, style: `background:${WP_PREVIEW[id]}`, title: label });
            card.append(h('span', {}, label));
            card.addEventListener('click', () => { saveSettings({ wallpaper: id }); show('appearance'); });
            grid.append(card);
          }
          return h('div', { class: 'set-row', style: 'flex-direction:column;align-items:stretch' },
            h('div', { class: 'set-info', style: 'margin-bottom:.5rem' }, h('div', { class: 'set-name' }, 'Desktop background'), h('div', { class: 'set-desc' }, 'Calm scenes keep icons and windows readable.')),
            grid);
        })(),
      ),
      group('Text & motion',
        row('Font size', `${Math.round(settings.fontScale * 100)}% across the whole shell.`, (() => {
          const label = h('span', { style: 'font-size:.68rem;color:var(--muted);min-width:2.6rem;text-align:right' }, `${Math.round(settings.fontScale * 100)}%`);
          const r = rangeControl({ min: 0.85, max: 1.3, step: 0.05, value: settings.fontScale, label: 'Font size', onInput: v => { label.textContent = `${Math.round(v * 100)}%`; saveSettings({ fontScale: v }); } });
          return h('div', { style: 'display:flex;align-items:center;gap:.4rem;width:11rem' }, r, label);
        })()),
        row('Window animations', 'Subtle open and close transitions.', switchControl(settings.animations, v => saveSettings({ animations: v }), 'Animations')),
        row('Dock position', null, selectControl([{ value: 'bottom', label: 'Bottom' }, { value: 'top', label: 'Top' }], settings.dockPosition, v => saveSettings({ dockPosition: v }), { label: 'Dock position' })),
      ),
    );
    return wrap;
  });

  /* -------- Editor -------- */
  section('editor', 'Editor', 'code', () => h('div', {},
    h('h2', {}, 'Editor'),
    h('p', { class: 'pane-sub' }, 'Monaco, bundled locally.'),
    group('Editing',
      row('Vim mode', 'Normal / Insert modes with :w, :q and :wq.', switchControl(settings.vim, v => saveSettings({ vim: v }), 'Vim mode')),
      row('Word wrap', null, switchControl(settings.wordWrap, v => saveSettings({ wordWrap: v }), 'Word wrap')),
      row('Minimap', null, switchControl(settings.minimap, v => saveSettings({ minimap: v }), 'Minimap')),
      row('Tab size', null, selectControl([{ value: 2, label: '2 spaces' }, { value: 4, label: '4 spaces' }], settings.tabSize, v => saveSettings({ tabSize: v }), { label: 'Tab size' })),
      row('Editor font size', null, (() => {
        const r = rangeControl({ min: 11, max: 20, step: 1, value: settings.editorFontSize, label: 'Editor font size', onInput: v => saveSettings({ editorFontSize: v }) });
        return h('div', { style: 'width:9rem' }, r);
      })()),
    ),
  ));

  /* -------- Terminal -------- */
  section('terminal', 'Terminal', 'terminal', () => h('div', {},
    h('h2', {}, 'Terminal'),
    h('p', { class: 'pane-sub' }, 'A real shell on your machine, rendered with xterm.js.'),
    group('Display',
      row('Font size', null, (() => {
        const r = rangeControl({ min: 11, max: 18, step: 1, value: settings.termFontSize, label: 'Terminal font size', onInput: v => saveSettings({ termFontSize: v }) });
        return h('div', { style: 'width:9rem' }, r);
      })()),
    ),
    group('Language',
      h('div', { class: 'set-row' }, h('div', { class: 'set-info' },
        h('div', { class: 'set-name' }, 'English only'),
        h('div', { class: 'set-desc' }, 'Terminal output is the raw shell - whatever your commands print. The UI around it is English, like Linux tools expect.'))),
    ),
  ));

  /* -------- Storage -------- */
  section('storage', 'Storage', 'disk', () => {
    const wrap = h('div');
    wrap.append(h('h2', {}, 'Storage'), h('p', { class: 'pane-sub' }, 'Disk figures come from the filesystem your Home folder lives on.'));
    const meter = h('i');
    const kv = h('div', { class: 'sys-kv' });
    const diskRow = h('div', { class: 'set-row', style: 'flex-direction:column;align-items:stretch;gap:.5rem' },
      h('div', { class: 'set-info' }, h('div', { class: 'set-name' }, 'Disk'), h('div', { class: 'set-desc' }, 'Loading…')),
      h('div', { class: 'meter' }, meter), kv);
    wrap.append(diskRow);
    api.bootstrap().then(b => {
      const pct = b.disk.total ? (b.disk.used / b.disk.total) * 100 : 0;
      meter.style.width = `${pct}%`;
      meter.className = pct > 90 ? 'hot' : pct > 70 ? 'warn' : '';
      diskRow.querySelector('.set-desc').textContent = `${fmtBytes(b.disk.free)} free of ${fmtBytes(b.disk.total)} (${Math.round(pct)}% used) · root ${b.root}`;
      kv.innerHTML = '';
      kv.append(
        h('span', { class: 'k' }, 'Used'), h('span', { class: 'v' }, fmtBytes(b.disk.used)),
        h('span', { class: 'k' }, 'Free'), h('span', { class: 'v' }, fmtBytes(b.disk.free)),
        h('span', { class: 'k' }, 'User'), h('span', { class: 'v' }, `${b.user}@${b.host}`),
      );
    }).catch(err => toast(err.message, { error: true }));
    const auditBox = h('div', { class: 'audit-list' }, 'Loading audit log…');
    wrap.append(group('Audit log', h('div', { class: 'set-row', style: 'flex-direction:column;align-items:stretch;gap:.5rem' },
      h('div', { class: 'set-info' }, h('div', { class: 'set-name' }, 'Recent actions'), h('div', { class: 'set-desc' }, 'Writes, uploads, renames and trash operations. File contents are never logged.')),
      auditBox)));
    api.audit().then(a => {
      auditBox.innerHTML = '';
      if (!a.lines.length) { auditBox.textContent = 'Nothing logged yet.'; return; }
      for (const line of a.lines) {
        try {
          const e = JSON.parse(line);
          auditBox.append(h('div', {}, `${new Date(e.t).toLocaleString()}  ${e.action.padEnd(14)} ${e.result.padEnd(4)} ${e.target}`));
        } catch { auditBox.append(h('div', {}, line)); }
      }
    });
    return wrap;
  });

  /* -------- About -------- */
  section('about', 'About', 'info', () => h('div', {},
    h('h2', {}, 'About'),
    h('p', { class: 'pane-sub' }, 'What this desktop is, and what it is not.'),
    group('OpenCode OS',
      h('div', { class: 'set-row' }, h('div', { class: 'set-info' },
        h('div', { class: 'set-name' }, 'OpenCode OS 1.0.0'),
        h('div', { class: 'set-desc' }, 'A desktop-style web shell for this machine: files, a real terminal, an editor, previews and live system status. Inspired by Muse OS, an unofficial community project; this one is not affiliated with Meta or Muse either.')),
      ),
      h('div', { class: 'set-row' }, h('div', { class: 'set-info' },
        h('div', { class: 'set-name' }, 'Honest limits'),
        h('div', { class: 'set-desc' }, 'It is not an operating system. It runs inside a browser tab on 127.0.0.1 and has exactly the file access and shell access of the user who started it. Native PDF viewing and file-picker dialogs come from the browser.')),
      ),
    ),
    group('Built with', h('div', { class: 'set-row' }, h('div', { class: 'set-info' },
      h('div', { class: 'set-desc' }, 'Node.js · xterm.js · Monaco Editor · monaco-vim · Geist typeface · vanilla CSS/JS. Icons are hand-drawn SVG.')),
    )),
  ));

  onSettings(() => { /* settings app reflects state on next section render */ });
  show('appearance');
  return win;
}

/* Terminal: real PTY sessions over WebSocket, xterm.js front end. */

import { terminalUrl } from '../api.js';
import { h } from '../ui.js';
import { openWindow } from '../wm.js';
import { settings } from '../state.js';

let xtermPromise = null;
function loadXterm() {
  if (window.Terminal && window.FitAddon) return Promise.resolve();
  if (!xtermPromise) {
    xtermPromise = new Promise((resolve, reject) => {
      const s1 = h('script', { src: '/vendor/xterm/xterm.js' });
      s1.onload = () => {
        const s2 = h('script', { src: '/vendor/xterm/addon-fit.js' });
        s2.onload = () => resolve();
        s2.onerror = () => reject(new Error('Failed to load xterm addon'));
        document.head.append(s2);
      };
      s1.onerror = () => reject(new Error('Failed to load xterm'));
      document.head.append(s1);
    });
  }
  return xtermPromise;
}

const THEME = {
  background: '#211913', foreground: '#F2E7D3', cursor: '#F2A25C', cursorAccent: '#211913',
  selectionBackground: 'rgba(242, 162, 92, .28)',
  black: '#3A2B1F', red: '#E0836F', green: '#9DBE7E', yellow: '#E8C97E',
  blue: '#8FB7FF', magenta: '#D6A6E0', cyan: '#8FD0C5', white: '#F2E7D3',
  brightBlack: '#6E5B48', brightRed: '#F29A86', brightGreen: '#B5D896', brightYellow: '#F2D896',
  brightBlue: '#ABCBFF', brightMagenta: '#E6BFF0', brightCyan: '#A8E6DA', brightWhite: '#FFF9EC',
};

const CHIPS = ['ls -la', 'pwd', 'cd ~', 'clear', 'df -h'];

let sessionSeq = 0;

export async function openTerminal() {
  const win = openWindow({
    appId: 'terminal', title: 'Terminal', icon: 'terminal',
    width: 880, height: 540, minWidth: 420, minHeight: 260,
  });

  const root = h('div', { class: 'term-app' });
  const tabsBar = h('div', { class: 'term-tabs', role: 'tablist', 'aria-label': 'Terminal sessions' });
  const body = h('div', { style: 'flex:1;min-height:0;display:flex;flex-direction:column;position:relative' });
  const chips = h('div', { class: 'term-chips' });
  for (const cmd of CHIPS) {
    const chip = h('button', { class: 'term-chip' }, cmd);
    chip.addEventListener('click', () => { activeSession()?.send(cmd + '\r'); activeSession()?.term.focus(); });
    chips.append(chip);
  }
  root.append(tabsBar, body, chips);
  win.body.append(root);

  const sessions = [];
  let active = null;

  const newTabBtn = h('button', { class: 'new-tab', title: 'New terminal session', 'aria-label': 'New terminal session' }, '+');
  newTabBtn.addEventListener('click', () => createSession());
  tabsBar.append(newTabBtn);

  function activeSession() { return active; }

  function setActive(s) {
    active = s;
    for (const other of sessions) {
      other.host.style.display = other === s ? '' : 'none';
      other.tab.classList.toggle('active', other === s);
    }
    requestAnimationFrame(() => { try { s.fit.fit(); } catch {} s.term.focus(); });
  }

  async function createSession() {
    await loadXterm();
    const id = ++sessionSeq;
    const host = h('div', { class: 'term-host', style: 'display:none' });
    body.append(host);

    const term = new window.Terminal({
      fontFamily: "'Geist Mono', ui-monospace, monospace",
      fontSize: settings.termFontSize,
      theme: THEME,
      cursorBlink: true,
      scrollback: 5000,
      allowProposedApi: true,
      macOptionIsMeta: true,
    });
    const fit = new window.FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open(host);
    try { fit.fit(); } catch {}

    const ws = new WebSocket(terminalUrl());
    const send = data => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'input', data })); };
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
    });
    ws.addEventListener('message', ev => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'output') term.write(msg.data);
        if (msg.type === 'exit') term.write('\r\n\x1b[38;5;180m[session ended]\x1b[0m\r\n');
      } catch {}
    });
    ws.addEventListener('close', () => {
      term.write('\r\n\x1b[38;5;180m[connection closed]\x1b[0m\r\n');
    });
    ws.addEventListener('error', () => {
      term.write('\r\n\x1b[31mCould not reach the terminal service. Is the server running?\x1b[0m\r\n');
    });

    term.onData(data => send(data));
    term.onResize(({ cols, rows }) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'resize', cols, rows })); });

    const label = h('span', {}, `Terminal ${id}`);
    term.onTitleChange(t => { if (t) label.textContent = t.length > 26 ? t.slice(0, 26) + '…' : t; });
    const closeBtn = h('button', { class: 'tab-x', title: 'Close session', 'aria-label': 'Close session' }, '×');
    const tab = h('div', { class: 'term-tab', role: 'tab' }, label, closeBtn);
    tab.addEventListener('click', e => { if (!e.target.closest('.tab-x')) setActive(s); });
    closeBtn.addEventListener('click', e => { e.stopPropagation(); closeSession(s); });
    tabsBar.insertBefore(tab, newTabBtn);

    const s = {
      id, term, fit, host, tab, ws,
      send,
      dispose() {
        try { ws.close(); } catch {}
        try { term.dispose(); } catch {}
        host.remove(); tab.remove();
        const i = sessions.indexOf(s); if (i >= 0) sessions.splice(i, 1);
        if (active === s) {
          if (sessions.length) setActive(sessions[sessions.length - 1]);
          else win.close();
        }
      },
    };
    sessions.push(s);
    setActive(s);
    return s;
  }

  function closeSession(s) { s.dispose(); }

  const ro = new ResizeObserver(() => {
    if (!active) return;
    const host = active.host;
    if (host.offsetWidth < 40 || host.offsetHeight < 40) return;
    try { active.fit.fit(); } catch {}
  });
  ro.observe(body);

  win.onClose = () => { for (const s of [...sessions]) s.dispose(); return true; };
  win.onFocus = () => active?.term.focus();

  await createSession();
  return win;
}

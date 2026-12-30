/* Editor: Monaco with tabs, dirty tracking, conflict-safe save, Vim mode. */

import { api } from '../api.js';
import { h, basename, dialog, toast } from '../ui.js';
import { openWindow } from '../wm.js';
import { settings, onSettings, effectiveTheme } from '../state.js';

let monacoPromise = null;
function loadMonaco() {
  if (window.monaco) return Promise.resolve(window.monaco);
  if (!monacoPromise) {
    monacoPromise = new Promise((resolve, reject) => {
      const s = h('script', { src: '/vendor/monaco/loader.js' });
      s.onload = () => {
        window.require.config({ paths: { vs: '/vendor/monaco' } });
        window.require(['vs/editor/editor.main'], () => {
          defineThemes();
          resolve(window.monaco);
        }, err => reject(err || new Error('Monaco failed to load')));
      };
      s.onerror = () => reject(new Error('Failed to load Monaco loader'));
      document.head.append(s);
    });
  }
  return monacoPromise;
}

function themeName() { return effectiveTheme() === 'dark' ? 'ocos-dark' : 'ocos-light'; }

function defineThemes() {
  const m = window.monaco;
  m.editor.defineTheme('ocos-light', {
    base: 'vs', inherit: true,
    rules: [
      { token: 'comment', foreground: '9B8A72', fontStyle: 'italic' },
      { token: 'keyword', foreground: '006BFF' },
      { token: 'string', foreground: 'B5651D' },
      { token: 'number', foreground: 'A15C2F' },
    ],
    colors: {
      'editor.background': '#FFFCF5', 'editor.foreground': '#33261A',
      'editorLineNumber.foreground': '#BCAA8E', 'editorLineNumber.activeForeground': '#6B5B49',
      'editor.lineHighlightBackground': '#F7F0E0', 'editor.selectionBackground': '#D9E8FF',
      'editorCursor.foreground': '#006BFF', 'editorIndentGuide.background1': '#EFE5D0',
      'editorWidget.background': '#FFFCF5', 'editorWidget.border': '#E4D8C3',
      'editorSuggestWidget.background': '#FFFCF5', 'editorSuggestWidget.selectedBackground': '#F1E9D9',
      'scrollbarSlider.background': '#D3C4A955',
    },
  });
  m.editor.defineTheme('ocos-dark', {
    base: 'vs-dark', inherit: true,
    rules: [
      { token: 'comment', foreground: '8F7C66', fontStyle: 'italic' },
      { token: 'keyword', foreground: '6EA8FF' },
      { token: 'string', foreground: 'E0A870' },
    ],
    colors: {
      'editor.background': '#2B2119', 'editor.foreground': '#F3E9D8',
      'editorLineNumber.foreground': '#6E5B48', 'editorLineNumber.activeForeground': '#CDBBA4',
      'editor.lineHighlightBackground': '#33281E', 'editor.selectionBackground': '#3D5A85',
      'editorCursor.foreground': '#F2A25C', 'editorIndentGuide.background1': '#3B2E22',
      'editorWidget.background': '#2E241C', 'editorWidget.border': '#44362A',
      'scrollbarSlider.background': '#59473655',
    },
  });
}

let monacoVimPromise = null;
function loadMonacoVim() {
  if (window.MonacoVim) return Promise.resolve(window.MonacoVim);
  if (!monacoVimPromise) {
    monacoVimPromise = (async () => {
      const src = await (await fetch('/vendor/monaco-vim/monaco-vim.js')).text();
      const run = new Function('exports', 'module', 'define', `${src}\n//# sourceURL=monaco-vim.js`);
      run({}, undefined, undefined);
      return window.MonacoVim;
    })();
  }
  return monacoVimPromise;
}

const LANG = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  json: 'json', md: 'markdown', html: 'html', htm: 'html', css: 'css', scss: 'css', less: 'css',
  py: 'python', rb: 'ruby', go: 'go', rs: 'rust', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp',
  java: 'java', kt: 'kotlin', sh: 'shell', bash: 'shell', zsh: 'shell', toml: 'ini', ini: 'ini',
  yml: 'yaml', yaml: 'yaml', xml: 'xml', sql: 'sql', php: 'php', lua: 'lua', svg: 'xml',
  txt: 'plaintext', log: 'plaintext', csv: 'plaintext', vue: 'html', svelte: 'html',
};
const langFor = name => LANG[(name.split('.').pop() || '').toLowerCase()] || 'plaintext';

let current = null;

export async function openEditor(opts = {}) {
  if (current && !current.win.closed) {
    if (opts.path) await current.openFile(opts.path);
    current.win.focus();
    return current.win;
  }
  const monaco = await loadMonaco();
  const win = openWindow({
    appId: 'editor', title: 'Editor', icon: 'editor',
    width: 1020, height: 660, minWidth: 480, minHeight: 300,
  });

  const root = h('div', { class: 'editor-app' });
  const tabsBar = h('div', { class: 'editor-tabs', role: 'tablist', 'aria-label': 'Open files' });
  const host = h('div', { class: 'editor-host' });
  const emptyEl = h('div', { class: 'editor-empty' }, 'Open a text file from Files, or use Terminal.');
  const statusLang = h('span', {}, '');
  const statusPos = h('span', {}, '');
  const statusVim = h('span', { style: 'font-weight:600;color:var(--ink-2)' }, '');
  const statusIndent = h('span', {}, '');
  const statusBar = h('div', { class: 'editor-status' }, statusLang, h('span', { class: 'spacer' }), statusPos, statusIndent, statusVim);
  root.append(tabsBar, host, statusBar);
  win.body.append(root);
  host.append(emptyEl);

  const editor = monaco.editor.create(host, {
    theme: themeName(),
    fontFamily: "'Geist Mono', ui-monospace, monospace",
    fontSize: settings.editorFontSize,
    automaticLayout: true,
    minimap: { enabled: settings.minimap },
    wordWrap: settings.wordWrap ? 'on' : 'off',
    smoothScrolling: true,
    cursorBlinking: 'smooth',
    padding: { top: 8 },
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
    renderWhitespace: 'selection',
  });
  editor.setModel(null);

  const tabs = [];
  let activeTab = null;
  let vimHandle = null;
  let forceClose = false;

  function updateEmpty() { emptyEl.style.display = tabs.length ? 'none' : ''; }

  function tabEl(tab) {
    const dirty = h('span', { class: 'dirty', style: 'display:none' });
    const nameEl = h('span', { class: 'tab-name' }, basename(tab.path));
    const closeBtn = h('button', { class: 'tab-close', title: 'Close', 'aria-label': `Close ${tab.path}` }, '×');
    const el = h('div', { class: 'tab', role: 'tab', title: tab.path }, nameEl, dirty, closeBtn);
    el.addEventListener('click', e => { if (!e.target.closest('.tab-close')) setActive(tab); });
    closeBtn.addEventListener('click', e => { e.stopPropagation(); closeTab(tab); });
    tab.el = el; tab.dirtyEl = dirty;
    return el;
  }

  function isDirty(tab) { return tab.model && tab.model.getAlternativeVersionId() !== tab.savedVersion; }

  function refreshTab(tab) {
    if (!tab.el) return;
    tab.el.classList.toggle('active', tab === activeTab);
    tab.dirtyEl.style.display = isDirty(tab) ? '' : 'none';
  }

  function setActive(tab) {
    if (activeTab) activeTab.viewState = editor.saveViewState();
    activeTab = tab;
    editor.setModel(tab.model);
    if (tab.viewState) editor.restoreViewState(tab.viewState);
    tabs.forEach(refreshTab);
    statusLang.textContent = (tab.model.getLanguageId() || 'plaintext').toUpperCase();
    statusIndent.textContent = `Spaces: ${settings.tabSize}`;
    editor.focus();
    persistTabs();
  }

  async function openFile(path) {
    if (!path) return;
    const existing = tabs.find(t => t.path === path);
    if (existing) return setActive(existing);
    let data;
    try { data = await api.read(path); }
    catch (err) {
      if (/Binary/.test(err.message)) { import('./preview.js').then(m => m.openPreview({ path })); return; }
      toast(`${basename(path)}: ${err.message}`, { error: true }); return;
    }
    const uri = monaco.Uri.file('/' + path);
    const model = monaco.editor.createModel(data.content, langFor(path), uri);
    model.updateOptions({ tabSize: settings.tabSize, insertSpaces: true });
    const tab = { path, model, mtime: data.mtime, savedVersion: model.getAlternativeVersionId(), viewState: null };
    model.onDidChangeContent(() => refreshTab(tab));
    tabs.push(tab);
    tabsBar.append(tabEl(tab));
    updateEmpty();
    setActive(tab);
  }

  async function closeTab(tab) {
    if (isDirty(tab)) {
      const r = await dialog({ title: 'Unsaved changes', message: `“${basename(tab.path)}” has unsaved changes.`, buttons: [{ label: 'Cancel' }, { label: 'Discard', danger: true }, { label: 'Save', primary: true }] });
      if (!r || r.index === 0) return;
      if (r.index === 2 && !(await saveTab(tab))) return;
    }
    const i = tabs.indexOf(tab);
    tabs.splice(i, 1);
    tab.el.remove();
    if (activeTab === tab) {
      activeTab = null;
      editor.setModel(null);
      if (tabs.length) setActive(tabs[Math.max(0, i - 1)]);
    }
    tab.model.dispose();
    updateEmpty();
    persistTabs();
  }

  async function saveTab(tab, { force = false } = {}) {
    if (!tab) return true;
    const content = tab.model.getValue();
    try {
      const res = await api.write(tab.path, content, force ? undefined : tab.mtime);
      tab.mtime = res.mtime;
      tab.savedVersion = tab.model.getAlternativeVersionId();
      refreshTab(tab);
      toast(`Saved ${basename(tab.path)}`);
      return true;
    } catch (err) {
      if (/changed on disk/.test(err.message)) {
        const r = await dialog({
          title: 'File changed on disk',
          message: `“${basename(tab.path)}” was modified outside the editor since you opened it.`,
          buttons: [{ label: 'Cancel' }, { label: 'Reload', primary: false }, { label: 'Save as copy' }, { label: 'Overwrite', danger: true }],
        });
        if (!r) return false;
        if (r.index === 1) {
          const data = await api.read(tab.path);
          tab.model.setValue(data.content);
          tab.mtime = data.mtime;
          tab.savedVersion = tab.model.getAlternativeVersionId();
          refreshTab(tab);
          return true;
        }
        if (r.index === 2) {
          const name = await dialog({ title: 'Save as copy', fields: [{ value: basename(tab.path) }], buttons: [{ label: 'Cancel' }, { label: 'Save', primary: true }] });
          if (!name) return false;
          const newPath = tab.path.includes('/') ? tab.path.slice(0, tab.path.lastIndexOf('/') + 1) + name.values[0] : name.values[0];
          await api.write(newPath, content);
          toast(`Saved copy as ${basename(newPath)}`);
          return true;
        }
        if (r.index === 3) return saveTab(tab, { force: true });
        return false;
      }
      toast(err.message, { error: true });
      return false;
    }
  }

  function persistTabs() {
    try { localStorage.setItem('ocos.editor.tabs', JSON.stringify(tabs.map(t => t.path))); } catch {}
  }

  editor.addAction({
    id: 'ocos-save', label: 'Save file', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
    run: () => { saveTab(activeTab); },
  });
  editor.addAction({
    id: 'ocos-close-tab', label: 'Close tab', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyW],
    run: () => { if (activeTab) closeTab(activeTab); },
  });
  editor.onDidChangeCursorPosition(e => {
    statusPos.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
  });

  async function applyVim() {
    const statusOn = settings.vim;
    if (statusOn && !vimHandle) {
      const Vim = await loadMonacoVim();
      vimHandle = Vim.initVimMode(editor, statusVim);
    } else if (!statusOn && vimHandle) {
      vimHandle.dispose(); vimHandle = null; statusVim.textContent = '';
    }
  }
  applyVim();

  const unsub = onSettings(() => {
    editor.updateOptions({
      theme: themeName(),
      fontSize: settings.editorFontSize,
      wordWrap: settings.wordWrap ? 'on' : 'off',
      minimap: { enabled: settings.minimap },
    });
    for (const t of tabs) t.model.updateOptions({ tabSize: settings.tabSize, insertSpaces: true });
    statusIndent.textContent = `Spaces: ${settings.tabSize}`;
    applyVim();
  });

  win.onClose = () => {
    if (forceClose) { unsub(); return true; }
    const dirty = tabs.filter(isDirty);
    if (!dirty.length) { unsub(); return true; }
    dialog({ title: 'Unsaved changes', message: `${dirty.length} tab(s) have unsaved changes.`, buttons: [{ label: 'Cancel' }, { label: 'Discard all', danger: true }, { label: 'Save all', primary: true }] }).then(async r => {
      if (!r || r.index === 0) return;
      if (r.index === 2) { for (const t of dirty) if (!(await saveTab(t))) return; }
      forceClose = true;
      win.close();
    });
    return false;
  };

  current = { win, openFile, tabs };
  win.onClose = (w => {
    const prev = win.onClose;
    return (...args) => { const r = prev(...args); if (r) current = null; return r; };
  })(win.onClose);

  updateEmpty();
  // restore previously open tabs
  try {
    const saved = JSON.parse(localStorage.getItem('ocos.editor.tabs') || '[]');
    for (const path of saved) await openFile(path);
    if (saved.length) editor.setModel(tabs.length ? activeTab?.model ?? null : null);
  } catch {}

  if (opts.path) await openFile(opts.path);
  return win;
}

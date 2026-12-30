/* Files: browse the real filesystem, upload, organize, trash, preview. */

import { api } from '../api.js';
import {
  h, fmtBytes, fmtDate, basename, joinPath, fileGlyph, fileKind, isTextual,
  contextMenu, dialog, confirmDialog, promptDialog, toast, iconEl, glyph,
} from '../ui.js';
import { openWindow, findWindow } from '../wm.js';

const clipboard = { mode: null, paths: [] };
const LAST = 'ocos.files.last';

export function openFiles(opts = {}) {
  const win = openWindow({
    appId: opts.singleton ? 'files-single' : 'files',
    title: 'Files', icon: 'files', width: 980, height: 640, minWidth: 560, minHeight: 380,
    singleton: !!opts.singleton,
  });

  const state = {
    location: opts.location || 'home', // home | recent | trash
    path: opts.path ?? localStorage.getItem(LAST) ?? '',
    entries: [],
    selection: new Set(),
    view: localStorage.getItem('ocos.files.view') || 'grid',
    sortKey: 'name', sortDir: 1, foldersFirst: true,
    query: '', recursive: false, showHidden: false,
    loading: false, trashItems: [], recentItems: [],
  };
  if (opts.path != null) state.path = opts.path;

  const root = h('div', { class: 'files app' });
  win.body.append(root);

  /* ---------- rail ---------- */
  const rail = h('div', { class: 'files-rail' });
  const railItems = [
    ['home', 'Home', 'home'],
    ['recent', 'Recent', 'clock'],
    ['trash', 'Trash', 'trash'],
  ];
  const railButtons = {};
  const updateRail = () => {
    for (const [key, btn] of Object.entries(railButtons)) btn.classList.toggle('active', state.location === key);
  };
  rail.append(h('div', { class: 'rail-label' }, 'Locations'));
  for (const [key, label, icon] of railItems) {
    const btn = h('button', { class: 'rail-item' }, iconEl(icon), h('span', {}, label));
    btn.addEventListener('click', () => { state.location = key; state.selection.clear(); load(); updateRail(); });
    railButtons[key] = btn;
    rail.append(btn);
  }
  rail.append(h('div', { class: 'rail-label' }, 'Actions'));
  const mkRailAction = (label, icon, fn) => {
    const b = h('button', { class: 'rail-item' }, iconEl(icon), h('span', {}, label));
    b.addEventListener('click', fn); rail.append(b); return b;
  };
  mkRailAction('Upload', 'upload', () => pickUpload());
  mkRailAction('New folder', 'plus', () => newFolder());

  /* ---------- toolbar ---------- */
  const backBtn = h('button', { class: 'btn ghost icon-only', title: 'Back', 'aria-label': 'Back' }, iconEl('chevronLeft'));
  const crumbs = h('div', { class: 'breadcrumbs' });
  const searchInput = h('input', { placeholder: 'Search…', 'aria-label': 'Search files', spellcheck: false });
  const searchField = h('label', { class: 'field files-search' }, iconEl('search'), searchInput);
  const recChip = h('button', { class: 'chip optional', title: 'Search subfolders too' }, 'recursive');
  recChip.addEventListener('click', () => { state.recursive = !state.recursive; recChip.classList.toggle('active', state.recursive); scheduleSearch(); });
  let searchTimer = 0;
  searchInput.addEventListener('input', () => scheduleSearch());
  function scheduleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = searchInput.value.trim(); load(); }, 250);
  }

  const viewSeg = h('div', { class: 'segmented', role: 'tablist', 'aria-label': 'View' });
  const gridBtn = h('button', { title: 'Grid view', 'aria-label': 'Grid view', class: state.view === 'grid' ? 'active' : '' }, iconEl('grid'));
  const listBtn = h('button', { title: 'List view', 'aria-label': 'List view', class: state.view === 'list' ? 'active' : '' }, iconEl('list'));
  gridBtn.addEventListener('click', () => setView('grid'));
  listBtn.addEventListener('click', () => setView('list'));
  viewSeg.append(gridBtn, listBtn);
  function setView(v) {
    state.view = v; localStorage.setItem('ocos.files.view', v);
    gridBtn.classList.toggle('active', v === 'grid'); listBtn.classList.toggle('active', v === 'list');
    renderListing();
  }

  const refreshBtn = h('button', { class: 'btn ghost icon-only optional', title: 'Refresh', 'aria-label': 'Refresh' }, iconEl('refresh'));
  refreshBtn.addEventListener('click', () => load());
  const uploadBtn = h('button', { class: 'btn primary' }, iconEl('upload'), h('span', { class: 'btn-label' }, 'Upload'));
  uploadBtn.addEventListener('click', () => pickUpload());
  const mkBtn = h('button', { class: 'btn ghost icon-only', title: 'New folder', 'aria-label': 'New folder' }, iconEl('plus'));
  mkBtn.addEventListener('click', () => newFolder());
  const hiddenBtn = h('button', { class: 'btn ghost icon-only optional', title: 'Toggle hidden files', 'aria-label': 'Toggle hidden files' }, iconEl('eye'));
  hiddenBtn.addEventListener('click', () => { state.showHidden = !state.showHidden; hiddenBtn.classList.toggle('primary', state.showHidden); load(); });

  const toolbar = h('div', { class: 'files-toolbar' },
    backBtn, crumbs,
    searchField, recChip,
    h('div', { class: 'spacer' }),
    mkBtn, uploadBtn, refreshBtn, hiddenBtn, viewSeg,
  );

  /* ---------- listing ---------- */
  const scroll = h('div', { class: 'files-scroll' });
  const statusbar = h('div', { class: 'files-statusbar' });
  const content = h('div', { class: 'files-content' }, toolbar, scroll, statusbar);

  const fileInput = h('input', { type: 'file', multiple: true, style: 'display:none' });
  fileInput.addEventListener('change', () => { uploadFiles([...fileInput.files]); fileInput.value = ''; });
  root.append(h('div', { class: 'files-main' }, rail, content), fileInput);

  backBtn.addEventListener('click', () => {
    if (state.location !== 'home') { state.location = 'home'; updateRail(); return load(); }
    if (state.path) { state.path = state.path.includes('/') ? state.path.slice(0, state.path.lastIndexOf('/')) : ''; load(); }
  });

  /* ---------- data ---------- */
  async function load() {
    if (state.location === 'trash') return loadTrash();
    if (state.location === 'recent') return loadRecent();
    state.selection.clear();
    state.loading = true;
    renderLoading();
    try {
      let data;
      if (state.query && state.recursive) data = await api.find(state.path, state.query);
      else data = await api.list(state.path);
      state.entries = data.entries || [];
      localStorage.setItem(LAST, state.path);
    } catch (err) {
      state.entries = [];
      toast(err.message, { error: true });
    } finally {
      state.loading = false;
      renderCrumbs();
      renderListing();
    }
  }

  async function loadTrash() {
    try {
      const data = await api.trashList();
      state.trashItems = data.items || [];
    } catch (err) { toast(err.message, { error: true }); }
    renderCrumbs(); renderListing();
  }

  async function loadRecent() {
    try {
      const data = await api.recent();
      state.recentItems = data.items || [];
    } catch (err) { toast(err.message, { error: true }); }
    renderCrumbs(); renderListing();
  }

  /* ---------- crumbs ---------- */
  function renderCrumbs() {
    crumbs.innerHTML = '';
    const crumbsFor = [['home', 'Home', () => { state.location = 'home'; state.path = ''; updateRail(); load(); }]];
    if (state.location === 'recent') crumbsFor.push(['recent', 'Recent', null]);
    else if (state.location === 'trash') crumbsFor.push(['trash', 'Trash', null]);
    else {
      let acc = '';
      for (const part of state.path.split('/').filter(Boolean)) {
        acc = joinPath(acc, part);
        const target = acc;
        crumbsFor.push([part, part, () => { state.path = target; load(); }]);
      }
    }
    crumbsFor.forEach(([key, label, fn], i) => {
      if (i > 0) crumbs.append(h('span', { class: 'crumb-sep' }, '/'));
      const b = h('button', { class: `crumb${i === crumbsFor.length - 1 ? ' last' : ''}` }, label);
      if (fn) b.addEventListener('click', fn);
      crumbs.append(b);
    });
    updateRail();
  }

  /* ---------- rendering ---------- */
  function visibleEntries() {
    let list = state.entries;
    if (!state.showHidden) list = list.filter(e => !e.name.startsWith('.'));
    if (state.query && !(state.recursive && state.location === 'home')) {
      const q = state.query.toLowerCase();
      list = list.filter(e => e.name.toLowerCase().includes(q));
    }
    const dir = state.sortDir;
    const key = state.sortKey;
    list = [...list].sort((a, b) => {
      if (state.foldersFirst) {
        const fa = a.type === 'dir' ? 0 : 1; const fb = b.type === 'dir' ? 0 : 1;
        if (fa !== fb) return fa - fb;
      }
      let va, vb;
      if (key === 'size') { va = a.size ?? 0; vb = b.size ?? 0; }
      else if (key === 'modified') { va = a.mtime ?? 0; vb = b.mtime ?? 0; }
      else if (key === 'type') { va = a.type === 'dir' ? 'folder' : (a.ext || 'file'); vb = b.type === 'dir' ? 'folder' : (b.ext || 'file'); }
      else { va = a.name.toLowerCase(); vb = b.name.toLowerCase(); }
      return (va < vb ? -1 : va > vb ? 1 : 0) * dir;
    });
    return list;
  }

  function renderLoading() {
    scroll.innerHTML = '';
    scroll.append(h('div', { class: 'empty-state', style: 'height:100%' }, h('div', { class: 'spinner' }), h('div', {}, 'Loading…')));
    statusbar.innerHTML = '';
  }

  function renderListing() {
    scroll.innerHTML = '';
    if (state.loading) return renderLoading();
    if (state.location === 'trash') return renderTrash();
    if (state.location === 'recent') return renderRecent();
    const list = visibleEntries();
    const selCount = state.selection.size;
    if (!list.length) {
      const empty = h('div', { class: 'empty-state', style: 'height:100%' },
        h('span', { class: 'empty-icon', html: glyph('folder') }),
        h('div', {}, state.query ? 'No files match your search.' : 'This folder is empty.'));
      scroll.append(empty);
    } else if (state.view === 'grid') {
      const gridEl = h('div', { class: 'file-grid' });
      for (const entry of list) gridEl.append(gridCard(entry));
      scroll.append(gridEl);
    } else {
      scroll.append(listTable(list));
    }
    const total = list.reduce((sum, e) => sum + (e.type === 'dir' ? 0 : (e.size || 0)), 0);
    statusbar.innerHTML = '';
    statusbar.append(...[
      h('span', {}, `${list.length} item${list.length === 1 ? '' : 's'}`),
      selCount ? h('span', {}, `· ${selCount} selected`) : null,
      h('span', { class: 'spacer' }),
      h('span', {}, `total ${fmtBytes(total)}`),
    ].filter(Boolean));
    bindEmptyContext();
  }

  function bindEmptyContext() {
    scroll.oncontextmenu = e => {
      if (e.target.closest('.file-card, .file-row')) return;
      e.preventDefault();
      emptyMenu(e.clientX, e.clientY);
    };
  }

  function entryPath(entry) { return entry.path || joinPath(state.path, entry.name); }
  const etype = e => e.type || e.kind || 'file';

  function gridCard(entry) {
    const p = entryPath(entry);
    const selected = state.selection.has(p);
    const thumb = h('div', { class: 'file-thumb' });
    if (etype(entry) === 'dir') thumb.innerHTML = `<span class="icon">${glyph('folder')}</span>`;
    else if (fileKind(entry) === 'image') thumb.append(h('img', { src: inlineUrl(p), loading: 'lazy', alt: '' }));
    else thumb.innerHTML = `<span class="icon">${glyph(fileGlyph(entry))}</span>`;
    const card = h('div', { class: `file-card${selected ? ' selected' : ''}`, tabIndex: 0, role: 'option', 'aria-selected': String(selected), title: entry.name },
      thumb,
      h('div', { class: 'file-name' }, entry.name),
      h('div', { class: 'file-sub' }, etype(entry) === 'dir' ? 'Folder' : fmtBytes(entry.size)),
    );
    card.addEventListener('click', e => selectEntry(p, e));
    card.addEventListener('dblclick', () => openEntry(entry));
    card.addEventListener('keydown', e => { if (e.key === 'Enter') openEntry(entry); });
    card.addEventListener('contextmenu', e => { e.preventDefault(); if (!state.selection.has(p)) { state.selection.clear(); state.selection.add(p); renderListing(); } itemMenu(entry, e.clientX, e.clientY); });
    return card;
  }

  function listTable(list) {
    const table = h('table', { class: 'file-list' });
    const sortTh = (label, key, extra = '') => {
      const th = h('th', { class: extra }, label + (state.sortKey === key ? (state.sortDir > 0 ? ' ↑' : ' ↓') : ''));
      th.addEventListener('click', () => {
        if (state.sortKey === key) state.sortDir *= -1; else { state.sortKey = key; state.sortDir = 1; }
        renderListing();
      });
      return th;
    };
    table.append(h('thead', {}, h('tr', {},
      sortTh('Name', 'name'), sortTh('Type', 'type'), sortTh('Size', 'size'), sortTh('Modified', 'modified'))));
    const tbody = h('tbody');
    for (const entry of list) {
      const p = entryPath(entry);
      const selected = state.selection.has(p);
      const nameCell = h('td', { class: 'cell-name' });
      if (etype(entry) === 'dir') nameCell.innerHTML = `<span class="icon">${glyph('folder')}</span>`;
      else if (fileKind(entry) === 'image') nameCell.append(h('img', { class: 'thumb-mini', src: inlineUrl(p), loading: 'lazy', alt: '' }));
      else nameCell.innerHTML = `<span class="icon">${glyph(fileGlyph(entry))}</span>`;
      nameCell.append(h('span', {}, entry.name));
      const row = h('tr', { class: selected ? 'selected' : '', tabIndex: 0 },
        nameCell,
        h('td', {}, etype(entry) === 'dir' ? 'Folder' : (entry.ext ? entry.ext.toUpperCase() : 'File')),
        h('td', { class: 'cell-size' }, etype(entry) === 'dir' ? '--' : fmtBytes(entry.size)),
        h('td', { class: 'cell-date' }, entry.mtime ? fmtDate(entry.mtime) : '--'),
      );
      row.addEventListener('click', e => selectEntry(p, e));
      row.addEventListener('dblclick', () => openEntry(entry));
      row.addEventListener('contextmenu', e => { e.preventDefault(); if (!state.selection.has(p)) { state.selection.clear(); state.selection.add(p); renderListing(); } itemMenu(entry, e.clientX, e.clientY); });
      tbody.append(row);
    }
    table.append(tbody);
    return table;
  }

  function renderTrash() {
    const items = state.trashItems;
    if (!items.length) {
      scroll.append(h('div', { class: 'empty-state', style: 'height:100%' }, h('span', { class: 'empty-icon', html: glyph('trash') }), h('div', {}, 'Trash is empty.')));
      statusbar.innerHTML = '';
      return;
    }
    const table = h('table', { class: 'file-list' });
    table.append(h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Original location'), h('th', {}, 'Size'), h('th', {}, 'Deleted'), h('th', {}, 'Actions'))));
    const tbody = h('tbody');
    for (const item of items) {
      const restore = h('button', { class: 'btn' }, 'Restore');
      restore.addEventListener('click', async () => { await api.trashRestore([item.id]); toast('Restored'); load(); });
      const del = h('button', { class: 'btn danger' }, 'Delete');
      del.addEventListener('click', async () => {
        if (!await confirmDialog('Delete permanently?', `“${item.name}” will be gone for good. This cannot be undone.`, { danger: true, okLabel: 'Delete forever' })) return;
        await api.trashDelete([item.id]); toast('Deleted permanently'); load();
      });
      tbody.append(h('tr', {},
        h('td', { class: 'cell-name' }, h('span', { class: 'icon', html: glyph(item.isDir ? 'folder' : 'file') }), item.name),
        h('td', {}, item.original || '--'),
        h('td', {}, item.isDir ? '--' : fmtBytes(item.size)),
        h('td', {}, fmtDate(item.trashedAt)),
        h('td', {}, h('div', { style: 'display:flex;gap:.3rem' }, restore, del)),
      ));
    }
    table.append(tbody);
    scroll.append(table);
    statusbar.innerHTML = '';
    const empty = h('button', { class: 'btn danger' }, 'Empty Trash');
    empty.addEventListener('click', async () => {
      if (!await confirmDialog('Empty Trash?', 'Every item in the trash will be deleted permanently.', { danger: true, okLabel: 'Empty Trash' })) return;
      await api.trashDelete(items.map(i => i.id)); toast('Trash emptied'); load();
    });
    statusbar.append(h('span', {}, `${items.length} items`), h('span', { class: 'spacer' }), empty);
  }

  function renderRecent() {
    const items = state.recentItems;
    if (!items.length) {
      scroll.append(h('div', { class: 'empty-state', style: 'height:100%' }, h('span', { class: 'empty-icon', html: glyph('clock') }), h('div', {}, 'Nothing recent yet. Edit or upload a file and it shows up here.')));
      return;
    }
    const list = h('div', { style: 'padding:.5rem' });
    for (const item of items) {
      const name = basename(item.path);
      const row = h('button', { class: 'rail-item', style: 'width:100%;padding:.55rem .7rem' },
        iconEl(fileKind({ name, ext: name.includes('.') ? name.split('.').pop() : '' }) === 'image' ? 'image' : 'file'),
        h('span', { style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, item.path),
        h('span', { style: 'color:var(--muted);font-size:.64rem;flex:none' }, `${item.action} · ${fmtDate(item.at)}`),
      );
      row.addEventListener('click', () => {
        const dir = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : '';
        state.location = 'home'; state.path = dir; state.selection.clear(); load();
      });
      list.append(row);
    }
    scroll.append(list);
  }

  /* ---------- selection ---------- */
  let lastSelected = null;
  function selectEntry(p, e) {
    if (e.shiftKey && lastSelected) {
      const all = [...scroll.querySelectorAll('.file-card, .file-list tbody tr')];
      const names = visibleEntries().map(en => entryPath(en));
      const i1 = names.indexOf(lastSelected); const i2 = names.indexOf(p);
      if (i1 >= 0 && i2 >= 0) {
        state.selection.clear();
        names.slice(Math.min(i1, i2), Math.max(i1, i2) + 1).forEach(n => state.selection.add(n));
      }
    } else if (e.metaKey || e.ctrlKey) {
      state.selection.has(p) ? state.selection.delete(p) : state.selection.add(p);
      lastSelected = p;
    } else {
      state.selection.clear(); state.selection.add(p); lastSelected = p;
    }
    renderListing();
  }

  /* ---------- open ---------- */
  function openEntry(entry) {
    const p = entryPath(entry);
    if (etype(entry) === 'dir') { state.path = p; state.selection.clear(); state.query = ''; searchInput.value = ''; load(); return; }
    const kind = fileKind(entry);
    if (['image', 'video', 'audio', 'pdf', 'md', 'archive'].includes(kind) || !isTextual(entry)) import('./preview.js').then(m => m.openPreview({ path: p }));
    else import('./editor.js').then(m => m.openEditor({ path: p }));
  }

  function openPath(path, mode) {
    const entry = { name: basename(path), type: 'file', ext: (path.split('.').pop() || '').toLowerCase() };
    const kind = fileKind(entry);
    if (mode === 'edit' || (isTextual(entry) && !['image', 'video', 'audio', 'pdf', 'archive'].includes(kind))) import('./editor.js').then(m => m.openEditor({ path }));
    else import('./preview.js').then(m => m.openPreview({ path }));
  }

  /* ---------- menus ---------- */
  function itemMenu(entry, x, y) {
    const p = entryPath(entry);
    const paths = state.selection.size ? [...state.selection] : [p];
    const single = paths.length === 1;
    contextMenu([
      { label: 'Open', icon: 'external', action: () => openEntry(entry) },
      etype(entry) !== 'dir' ? { label: 'Preview', icon: 'eye', action: () => import('./preview.js').then(m => m.openPreview({ path: p })) } : null,
      etype(entry) !== 'dir' && isTextual(entry) ? { label: 'Edit', icon: 'edit', action: () => import('./editor.js').then(m => m.openEditor({ path: p })) } : null,
      etype(entry) !== 'dir' ? { label: 'Download', icon: 'download', action: () => downloadPath(p) } : null,
      'sep',
      single ? { label: 'Rename', icon: 'edit', kbd: 'F2', action: () => renameEntry(entry) } : null,
      { label: 'Copy', icon: 'copy', kbd: 'Ctrl C', action: () => { clipboard.mode = 'copy'; clipboard.paths = paths; toast(`${paths.length} item${paths.length > 1 ? 's' : ''} copied`); } },
      { label: 'Cut', icon: 'move', kbd: 'Ctrl X', action: () => { clipboard.mode = 'cut'; clipboard.paths = paths; toast(`${paths.length} item${paths.length > 1 ? 's' : ''} ready to move`); } },
      'sep',
      { label: 'Move to Trash', icon: 'trash', danger: true, kbd: 'Del', action: () => trashPaths(paths) },
    ].filter(Boolean), x, y);
  }

  function emptyMenu(x, y) {
    contextMenu([
      { group: basename(state.path) || 'Home' },
      { label: 'New folder', icon: 'plus', action: () => newFolder() },
      { label: 'Upload files…', icon: 'upload', action: () => pickUpload() },
      clipboard.paths.length ? { label: `Paste ${clipboard.paths.length} item(s)`, icon: 'copy', action: () => pasteHere() } : null,
      'sep',
      { label: 'Refresh', icon: 'refresh', action: () => load() },
      { label: state.showHidden ? 'Hide hidden files' : 'Show hidden files', icon: 'eye', action: () => { state.showHidden = !state.showHidden; load(); } },
    ].filter(Boolean), x, y);
  }

  /* ---------- operations ---------- */
  async function newFolder() {
    const name = await promptDialog('New folder', { placeholder: 'Folder name', okLabel: 'Create' });
    if (!name) return;
    try { await api.mkdir(joinPath(state.path, name)); toast('Folder created'); load(); }
    catch (err) { toast(err.message, { error: true }); }
  }

  async function renameEntry(entry) {
    const name = await promptDialog('Rename', { value: entry.name, okLabel: 'Rename' });
    if (!name || name === entry.name) return;
    try { await api.rename(entryPath(entry), name); toast('Renamed'); load(); }
    catch (err) { toast(err.message, { error: true }); }
  }

  async function pasteHere() {
    if (!clipboard.paths.length) return;
    try {
      const res = await api.op(clipboard.mode === 'cut' ? 'move' : 'copy', clipboard.paths, state.path);
      const errs = res.results.filter(r => r.error);
      if (errs.length) toast(errs[0].error, { error: true });
      else toast(clipboard.mode === 'cut' ? 'Moved' : 'Copied');
      if (clipboard.mode === 'cut') clipboard.paths = [];
      load();
    } catch (err) { toast(err.message, { error: true }); }
  }

  async function trashPaths(paths) {
    try {
      await api.trash(paths);
      state.selection.clear();
      toast(paths.length > 1 ? `${paths.length} items moved to Trash` : 'Moved to Trash');
      load();
    } catch (err) { toast(err.message, { error: true }); }
  }

  function downloadPath(p) {
    const a = h('a', { href: api.downloadUrl(p), download: '' });
    document.body.append(a); a.click(); a.remove();
  }

  function pickUpload() { fileInput.click(); }

  let chunkedSupport = null;
  async function supportsChunked() {
    if (chunkedSupport !== null) return chunkedSupport;
    try { chunkedSupport = !!(await api.caps()).chunked_upload; } catch { chunkedSupport = false; }
    return chunkedSupport;
  }

  async function uploadFiles(files) {
    if (!files.length) return;
    const useChunks = await supportsChunked();
    let ok = 0;
    for (const file of files) {
      try {
        if (useChunks) {
          const CHUNK = 512 * 1024;
          if (file.size === 0) await api.uploadChunk(state.path, file.name, 0, file);
          for (let offset = 0; offset < file.size; offset += CHUNK) {
            await api.uploadChunk(state.path, file.name, offset, file.slice(offset, offset + CHUNK));
          }
        } else {
          await api.upload(state.path, file);
        }
        ok++;
      } catch (err) { toast(`${file.name}: ${err.message}`, { error: true }); }
    }
    if (ok) toast(`${ok} file${ok > 1 ? 's' : ''} uploaded`);
    load();
  }

  /* drag & drop */
  root.addEventListener('dragover', e => {
    if (state.location !== 'home') return;
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    if (!scroll.querySelector('.drop-hint')) scroll.append(h('div', { class: 'drop-hint' }, 'Drop to upload here'));
  });
  root.addEventListener('dragleave', e => {
    if (!root.contains(e.relatedTarget)) scroll.querySelector('.drop-hint')?.remove();
  });
  root.addEventListener('drop', e => {
    if (state.location !== 'home') return;
    e.preventDefault();
    scroll.querySelector('.drop-hint')?.remove();
    uploadFiles([...e.dataTransfer.files]);
  });

  /* keyboard */
  root.addEventListener('keydown', e => {
    if (e.target.closest('input')) return;
    if (e.key === 'Delete' && state.selection.size) trashPaths([...state.selection]);
    if (e.key === 'F2' && state.selection.size === 1) {
      const p = [...state.selection][0];
      const entry = state.entries.find(en => entryPath(en) === p);
      if (entry) renameEntry(entry);
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') pasteHere();
  });

  win.onClose = () => true;
  updateRail();
  renderCrumbs();
  load();
  return win;
}

export function inlineUrl(p) { return `/api/fs/download?path=${encodeURIComponent(p)}&inline=1`; }

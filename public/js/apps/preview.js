/* Preview: images, PDF, text, Markdown, video, audio, archive details. */

import { api } from '../api.js';
import {
  h, fmtBytes, fmtDate, basename, fileKind, extOf,
  renderMarkdown, toast, iconEl, glyph,
} from '../ui.js';
import { openWindow } from '../wm.js';

const inline = p => `/api/fs/download?path=${encodeURIComponent(p)}&inline=1`;

export function openPreview({ path }) {
  if (!path) {
    const win = openWindow({
      appId: 'preview', title: 'Preview', icon: 'preview',
      width: 840, height: 620, minWidth: 380, minHeight: 280,
    });
    win.body.append(h('div', { class: 'empty-state', style: 'height:100%' },
      h('span', { class: 'empty-icon', html: glyph('eye') }),
      h('div', {}, 'Open a file from Files to preview it here.')));
    return win;
  }
  const name = basename(path);
  const kind = fileKind({ name, ext: extOf(name) });
  const win = openWindow({
    appId: 'preview', title: name, icon: 'preview',
    width: 840, height: 620, minWidth: 380, minHeight: 280,
  });

  const metaName = h('span', { class: 'meta-name' }, name);
  const metaSub = h('span', { class: 'meta-sub' }, '…');
  const actions = h('div', { style: 'display:flex;gap:.35rem;align-items:center' });
  const dlBtn = h('button', { class: 'btn' }, iconEl('download'), 'Download');
  dlBtn.addEventListener('click', () => {
    const a = h('a', { href: api.downloadUrl(path), download: '' });
    document.body.append(a); a.click(); a.remove();
  });
  const editBtn = h('button', { class: 'btn' }, iconEl('edit'), 'Edit');
  editBtn.addEventListener('click', () => import('./editor.js').then(m => m.openEditor({ path })));
  const meta = h('div', { class: 'preview-meta' }, metaName, metaSub, h('span', { class: 'spacer' }), actions);
  const body = h('div', { class: 'preview-body' });
  const root = h('div', { class: 'preview-app' }, meta, body);
  win.body.append(root);

  api.stat(path).then(st => {
    metaSub.textContent = `${st.type === 'dir' ? 'Folder' : (extOf(name).toUpperCase() || 'File')} · ${fmtBytes(st.size)} · ${fmtDate(st.mtime)}`;
  }).catch(() => { metaSub.textContent = 'Details unavailable'; });

  const isTextish = ['md', 'text', 'code'].includes(kind) || (kind === 'other' && !extOf(name));

  if (isTextish && kind !== 'md') editBtn.style.display = '';
  else if (kind === 'md') editBtn.style.display = '';
  else editBtn.remove();
  actions.append(dlBtn);

  if (kind === 'image') {
    const img = h('img', { src: inline(path), alt: name });
    let zoom = 1;
    const zoomLabel = h('span', { style: 'font-size:.7rem;color:var(--muted);min-width:3rem;text-align:center' }, '100%');
    const apply = () => { img.style.transform = `scale(${zoom})`; zoomLabel.textContent = `${Math.round(zoom * 100)}%`; };
    const zIn = h('button', { class: 'btn icon-only', title: 'Zoom in' }, '+');
    const zOut = h('button', { class: 'btn icon-only', title: 'Zoom out' }, '−');
    const zFit = h('button', { class: 'btn' }, 'Fit');
    const z100 = h('button', { class: 'btn' }, '100%');
    zIn.addEventListener('click', () => { zoom = Math.min(8, zoom * 1.25); apply(); });
    zOut.addEventListener('click', () => { zoom = Math.max(0.1, zoom / 1.25); apply(); });
    zFit.addEventListener('click', () => { zoom = 1; img.style.maxWidth = '100%'; apply(); });
    z100.addEventListener('click', () => { zoom = 1; img.style.maxWidth = 'none'; apply(); });
    actions.append(zOut, zoomLabel, zIn, zFit, z100);
    body.append(h('div', { class: 'preview-center' }, img));
    img.addEventListener('load', () => { metaSub.textContent += ` · ${img.naturalWidth}×${img.naturalHeight}`; });
  } else if (kind === 'video') {
    body.append(h('div', { class: 'preview-media-wrap' }, h('video', { class: 'preview-media', src: inline(path), controls: true, autoplay: false }, 'Your browser cannot play this video format. Download it instead.')));
  } else if (kind === 'audio') {
    body.append(h('div', { class: 'preview-media-wrap' }, h('audio', { src: inline(path), controls: true })));
  } else if (kind === 'pdf') {
    body.append(h('iframe', { class: 'preview-pdf', src: inline(path), title: name }));
  } else if (kind === 'md') {
    const rendered = h('div', { class: 'preview-md' });
    const source = h('pre', { class: 'preview-text', style: 'display:none' });
    const seg = h('div', { class: 'segmented' });
    const bRendered = h('button', { class: 'active' }, 'Rendered');
    const bSource = h('button', {}, 'Source');
    bRendered.addEventListener('click', () => {
      rendered.style.display = ''; source.style.display = 'none';
      bRendered.classList.add('active'); bSource.classList.remove('active');
    });
    bSource.addEventListener('click', () => {
      rendered.style.display = 'none'; source.style.display = '';
      bSource.classList.add('active'); bRendered.classList.remove('active');
    });
    seg.append(bRendered, bSource);
    actions.append(seg);
    api.read(path).then(data => {
      rendered.innerHTML = renderMarkdown(data.content);
      source.textContent = data.content;
      if (data.truncated) toast('Large file: showing the first part only');
    }).catch(err => { body.append(h('div', { class: 'empty-state' }, err.message)); });
    body.append(rendered, source);
  } else if (isTextish) {
    api.read(path).then(data => {
      body.append(h('pre', { class: 'preview-text' }, data.content));
      if (data.truncated) toast('Large file: showing the first part only');
    }).catch(err => { body.append(h('div', { class: 'empty-state' }, err.message)); });
  } else {
    // details-only view for unknown / archive / binary types
    const details = h('div', { class: 'preview-details' });
    body.append(h('div', { class: 'preview-center' }, details));
    api.stat(path).then(st => {
      details.append(
        h('div', { class: 'detail-row' }, h('span', { class: 'k' }, 'Name'), h('span', { class: 'v' }, name)),
        h('div', { class: 'detail-row' }, h('span', { class: 'k' }, 'Type'), h('span', { class: 'v' }, extOf(name).toUpperCase() || 'File')),
        h('div', { class: 'detail-row' }, h('span', { class: 'k' }, 'Size'), h('span', { class: 'v' }, fmtBytes(st.size))),
        h('div', { class: 'detail-row' }, h('span', { class: 'k' }, 'Modified'), h('span', { class: 'v' }, fmtDate(st.mtime))),
        h('div', { class: 'detail-row' }, h('span', { class: 'k' }, 'Path'), h('span', { class: 'v' }, st.path || path)),
      );
      details.append(h('p', { style: 'font-size:.74rem;color:var(--muted);margin:.6rem 0 0;line-height:1.5' },
        kind === 'archive' ? 'Archive contents are not extracted here. Download and unpack it to see inside.' : 'No inline preview for this type. Download it to open with a local app.'));
    }).catch(err => details.append(h('div', {}, err.message)));
  }
  win.setExtra(null);
  return win;
}

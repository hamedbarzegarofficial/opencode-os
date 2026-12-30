/* Thin client over the local server API. */

async function call(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const body = isJson ? await res.json() : null;
  if (!res.ok) throw new Error((body && body.error) || `${res.status} ${res.statusText}`);
  return body;
}

const enc = encodeURIComponent;

export const api = {
  bootstrap: () => call('/api/bootstrap'),
  system: () => call('/api/system'),
  list: (path) => call(`/api/fs/list?path=${enc(path)}`),
  find: (path, q) => call(`/api/fs/find?path=${enc(path)}&q=${enc(q)}`),
  stat: (path) => call(`/api/fs/stat?path=${enc(path)}`),
  read: (path) => call(`/api/fs/read?path=${enc(path)}`),
  downloadUrl: (path) => `/api/fs/download?path=${enc(path)}`,
  write: (path, content, baseMtime) => call('/api/fs/write', { method: 'PUT', body: JSON.stringify({ path, content, baseMtime }) }),
  mkdir: (path) => call('/api/fs/mkdir', { method: 'POST', body: JSON.stringify({ path }) }),
  rename: (path, name) => call('/api/fs/rename', { method: 'POST', body: JSON.stringify({ path, name }) }),
  op: (op, paths, dest) => call('/api/fs/op', { method: 'POST', body: JSON.stringify({ op, paths, dest }) }),
  trash: (paths) => call('/api/fs/trash', { method: 'POST', body: JSON.stringify({ paths }) }),
  trashList: () => call('/api/trash'),
  trashRestore: (ids) => call('/api/trash/restore', { method: 'POST', body: JSON.stringify({ ids }) }),
  trashDelete: (ids) => call('/api/trash/delete', { method: 'POST', body: JSON.stringify({ ids }) }),
  recent: () => call('/api/recent'),
  opencode: () => call('/api/opencode'),
  caps: () => call('/api/caps'),
  audit: () => call('/api/audit'),
  async uploadChunk(dir, name, offset, blob) {
    const res = await fetch(`/api/fs/upload/chunk?path=${enc(dir)}&name=${enc(name)}&offset=${offset}`, { method: 'PUT', body: blob });
    if (!res.ok) {
      let msg = '';
      try { msg = (await res.json()).error; } catch {}
      throw new Error(msg || `Upload failed (${res.status})`);
    }
    return res.json();
  },
  async upload(dir, file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', `/api/fs/upload?path=${enc(dir)}&name=${enc(file.name)}`);
      xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        try {
          const body = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300) resolve(body);
          else reject(new Error(body.error || `Upload failed (${xhr.status})`));
        } catch { reject(new Error(`Upload failed (${xhr.status})`)); }
      };
      xhr.onerror = () => reject(new Error('Upload failed (network)'));
      xhr.send(file);
    });
  },
};

export function terminalUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws/terminal`;
}

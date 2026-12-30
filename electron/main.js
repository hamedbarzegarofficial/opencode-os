/* Electron shell: runs the OpenCode OS server in the main process and opens
 * one fullscreen window on it. */
'use strict';

const { app, BrowserWindow } = require('electron');
const path = require('path');

let mainWindow = null;
const SMOKE = process.env.OCOS_SMOKE === '1';

async function boot() {
  // Keep runtime data outside the read-only app package.
  process.env.OPENCODE_OS_DATA = path.join(app.getPath('userData'), 'data');

  const { startServer } = require('../server.js');
  const { port } = await startServer({ port: 0 });

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    fullscreen: !SMOKE,
    show: !SMOKE,
    backgroundColor: '#F5EFE3',
    title: 'OpenCode OS',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}`);

  if (SMOKE) {
    mainWindow.webContents.once('did-finish-load', () => {
      console.log('SMOKE OK');
      setTimeout(() => app.quit(), 300);
    });
    mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
      console.error('SMOKE FAIL', code, desc);
      app.exit(1);
    });
  }

  // F11 toggles fullscreen, Escape leaves it.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    } else if (input.key === 'Escape' && mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(false);
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(boot);
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (!mainWindow) boot(); });

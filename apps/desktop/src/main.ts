import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, session } from 'electron';
import { startRainShadowServer, type RunningServer } from '@rainshadow/server';
import { createPlatformAdapter } from './platform/index.js';
import { initAutoUpdater } from './updater.js';

const currentDir =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
let runningServer: RunningServer | null = null;

async function createMainWindow(): Promise<void> {
  const platform = createPlatformAdapter();
  const dbPath = path.join(platform.getDataDir(), 'rainshadow.db');
  const staticDir = app.isPackaged
    ? path.join(process.resourcesPath, 'web')
    : path.resolve(currentDir, '../../../packages/web/dist');

  runningServer = await startRainShadowServer({
    host: '127.0.0.1',
    port: 0, // Ephemeral loopback port to avoid collisions
    dbPath,
    staticDir,
  });

  const allowedOrigin = new URL(runningServer.url).origin;
  const settings = runningServer.store.getSettings();
  initAutoUpdater(settings.airGapMode);

  // Restrict browser permissions strictly to local media (webcam/mic for Morse RX)
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    try {
      const currentOrigin = new URL(webContents.getURL()).origin;
      if (currentOrigin === allowedOrigin && permission === 'media') {
        callback(true);
        return;
      }
    } catch {
      // Fall through to deny
    }
    callback(false);
  });

  // Enforce strict Air-Gap network isolation at the Electron session layer when enabled
  if (settings.airGapMode) {
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      const allow =
        details.url.startsWith(`${allowedOrigin}/`) ||
        details.url === allowedOrigin ||
        details.url.startsWith('devtools://');
      callback({ cancel: !allow });
    });
  }

  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.resolve(currentDir, '../build/icon.png');

  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    title: 'RainShadow — Offline Preparedness Suite',
    icon: iconPath,
    backgroundColor: '#0b110f',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Block popups and navigation away from the local RainShadow origin
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      if (new URL(targetUrl).origin !== allowedOrigin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  await win.loadURL(runningServer.url);
}

app.setAppUserModelId('dev.rainshadow.app');
app.whenReady().then(createMainWindow);

app.on('window-all-closed', async () => {
  if (runningServer) {
    await runningServer.close();
    runningServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

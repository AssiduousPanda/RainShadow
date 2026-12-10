import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow } from 'electron';
import { startRainShadowServer, type RunningServer } from '@rainshadow/server';
import { createPlatformAdapter } from './platform/index.js';
import { initAutoUpdater } from './updater.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let runningServer: RunningServer | null = null;

async function createMainWindow(): Promise<void> {
  const platform = createPlatformAdapter();
  const dbPath = path.join(platform.getDataDir(), 'rainshadow.db');
  const staticDir = app.isPackaged
    ? path.join(process.resourcesPath, 'web')
    : path.resolve(__dirname, '../../../packages/web/dist');

  runningServer = await startRainShadowServer({
    host: '127.0.0.1',
    port: 0, // Ephemeral loopback port to avoid collisions
    dbPath,
    staticDir,
  });

  const settings = runningServer.store.getSettings();
  initAutoUpdater(settings.airGapMode);

  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    title: 'RainShadow — Offline Preparedness Suite',
    backgroundColor: '#0b110f',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await win.loadURL(runningServer.url);
}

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

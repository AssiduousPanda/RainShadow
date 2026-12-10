import updaterPkg from 'electron-updater';
import { app } from 'electron';

const { autoUpdater } = updaterPkg;

/**
 * Checks GitHub Releases for Windows updates ONLY when packaged and NOT in Air-Gap mode.
 * Fails silently when offline so an emergency air-gapped PC never shows update errors.
 */
export function initAutoUpdater(airGapMode: boolean): void {
  if (airGapMode || !app.isPackaged) {
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('error', () => {
    // Offline or unreachable GitHub: remain completely silent.
  });

  autoUpdater.checkForUpdatesAndNotify().catch(() => {
    // Silent offline fallback.
  });
}

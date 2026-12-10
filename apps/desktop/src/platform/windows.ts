import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, shell } from 'electron';
import type { PlatformAdapter, SerialPortInfo } from '@rainshadow/core';

export class WindowsPlatformAdapter implements PlatformAdapter {
  readonly platform = 'windows' as const;

  getDataDir(): string {
    // Support portable USB mode if a portable.flag file exists next to the executable
    const exeDir = path.dirname(app.getPath('exe'));
    if (fs.existsSync(path.join(exeDir, 'portable.flag'))) {
      return path.join(exeDir, 'data');
    }
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'RainShadow', 'data');
  }

  getBackupDir(): string {
    return path.join(this.getDataDir(), 'backups');
  }

  async listSerialPorts(): Promise<SerialPortInfo[]> {
    // Phase 4: wire Windows COM port enumeration for Meshtastic / CHIRP K1 FTDI cables
    return [];
  }

  async openExternalPath(targetPath: string): Promise<void> {
    await shell.openPath(targetPath);
  }

  getAppVersion(): string {
    return app.getVersion();
  }
}

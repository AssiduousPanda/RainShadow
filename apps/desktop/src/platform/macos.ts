import os from 'node:os';
import path from 'node:path';
import { app, shell } from 'electron';
import type { PlatformAdapter, SerialPortInfo } from '@rainshadow/core';

/**
 * Future macOS PlatformAdapter stub.
 * Keeps all macOS path/hardware conventions cleanly isolated so porting to macOS
 * requires zero changes in @rainshadow/core, @rainshadow/server, or @rainshadow/web.
 */
export class MacOSPlatformAdapter implements PlatformAdapter {
  readonly platform = 'macos' as const;

  getDataDir(): string {
    return path.join(os.homedir(), 'Library', 'Application Support', 'RainShadow', 'data');
  }

  getBackupDir(): string {
    return path.join(this.getDataDir(), 'backups');
  }

  async listSerialPorts(): Promise<SerialPortInfo[]> {
    // Future macOS implementation: enumerate /dev/tty.usbserial* and /dev/cu.usbmodem*
    return [];
  }

  async openExternalPath(targetPath: string): Promise<void> {
    await shell.openPath(targetPath);
  }

  getAppVersion(): string {
    return app.getVersion();
  }
}

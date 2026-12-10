export type SupportedPlatform = 'windows' | 'macos' | 'linux';

export interface SerialPortInfo {
  path: string;
  manufacturer?: string;
  friendlyName?: string;
}

/**
 * OS-agnostic platform boundary.
 * Windows implements this in v1; macOS and Linux drop in cleanly later
 * with zero changes required in @rainshadow/core, @rainshadow/server, or @rainshadow/web.
 */
export interface PlatformAdapter {
  readonly platform: SupportedPlatform;
  getDataDir(): string;
  getBackupDir(): string;
  listSerialPorts(): Promise<SerialPortInfo[]>;
  openExternalPath(targetPath: string): Promise<void>;
  getAppVersion(): string;
}

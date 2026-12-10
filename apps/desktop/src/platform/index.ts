import type { PlatformAdapter } from '@rainshadow/core';
import { MacOSPlatformAdapter } from './macos.js';
import { WindowsPlatformAdapter } from './windows.js';

export function createPlatformAdapter(): PlatformAdapter {
  if (process.platform === 'darwin') {
    return new MacOSPlatformAdapter();
  }
  return new WindowsPlatformAdapter();
}

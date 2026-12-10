import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRainShadowServer } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDataDir =
  process.env.RAINSHADOW_DATA_DIR ||
  (process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'RainShadow', 'data')
    : path.join(os.homedir(), '.rainshadow', 'data'));

const dbPath = path.join(defaultDataDir, 'rainshadow.db');
const staticDir = path.resolve(__dirname, '../../web/dist');
const port = Number(process.env.PORT || 4177);

startRainShadowServer({ port, dbPath, staticDir }).then(({ url }) => {
  console.log(`RainShadow local server running at ${url}`);
  console.log(`Local SQLite database: ${dbPath}`);
});

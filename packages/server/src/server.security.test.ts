import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRainShadowServer } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function rawRequest(
  port: number,
  reqPath: string,
  method: string,
  headers: Record<string, string>,
  body?: string
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: reqPath, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf-8'),
          })
        );
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

describe('@rainshadow/server security controls', () => {
  it('blocks cross-origin exfiltration, DNS rebinding, path traversal, and oversized payloads', async () => {
    const staticDir = path.resolve(__dirname, '../../web/dist');
    const srv = await startRainShadowServer({ port: 0, dbPath: ':memory:', staticDir });

    try {
      // 1. Cross-origin request from malicious site -> 403
      const corsRes = await rawRequest(srv.port, '/api/members', 'GET', {
        Host: `127.0.0.1:${srv.port}`,
        Origin: 'https://evil.example',
      });
      assert.equal(corsRes.status, 403);

      // 2. DNS rebinding Host header -> 403
      const dnsRes = await rawRequest(srv.port, '/api/health', 'GET', {
        Host: `attacker.example:${srv.port}`,
      });
      assert.equal(dnsRes.status, 403);

      // 3. Static path traversal -> 403
      const travRes = await rawRequest(srv.port, '/%2e%2e/%2e%2e/package.json', 'GET', {
        Host: `127.0.0.1:${srv.port}`,
      });
      assert.equal(travRes.status, 403);

      // 4. Legitimate local request returns strict security headers & no-store
      const okRes = await rawRequest(srv.port, '/api/health', 'GET', {
        Host: `127.0.0.1:${srv.port}`,
      });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.headers['x-frame-options'], 'DENY');
      assert.equal(okRes.headers['x-content-type-options'], 'nosniff');
      assert.equal(okRes.headers['cache-control'], 'no-store');
      assert.ok(String(okRes.headers['content-security-policy']).includes("default-src 'self'"));

      // 5. Oversized > 2 MB body -> 413
      const hugeBody = JSON.stringify({ csv: 'A'.repeat(2 * 1024 * 1024 + 512) });
      const bigRes = await rawRequest(
        srv.port,
        '/api/tools/chirp-lint',
        'POST',
        {
          Host: `127.0.0.1:${srv.port}`,
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(hugeBody)),
        },
        hugeBody
      );
      assert.equal(bigRes.status, 413);
    } finally {
      await srv.close();
    }
  });
});

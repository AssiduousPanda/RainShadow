import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import {
  RainShadowStore,
  calculateCommunitySanitation,
  calculateWaterPurification,
  computeProactiveTasks,
  computeRunway,
  fixChirpCsv,
  lintChirpCsv,
  matchRecipesToStock,
  type AppSettings,
  type ChirpFixOptions,
  type GardenBed,
  type HouseholdMember,
  type KnowledgeArticle,
  type SupplyItem,
} from '@rainshadow/core';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export interface ServerOptions {
  port?: number;
  host?: string;
  dbPath: string;
  staticDir?: string;
}

export interface RunningServer {
  server: http.Server;
  store: RainShadowStore;
  port: number;
  url: string;
  close: () => Promise<void>;
}

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap to prevent memory exhaustion

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

function isAllowedHost(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  const hostname = hostHeader.split(':')[0].toLowerCase();
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';
}

function isAllowedOrigin(origin: string | undefined, serverPort: number): boolean {
  if (!origin) return true; // Same-origin non-CORS or direct local request
  try {
    const parsed = new URL(origin);
    const isLocalHost = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    const isAllowedPort =
      parsed.port === String(serverPort) || parsed.port === '5173';
    return parsed.protocol === 'http:' && isLocalHost && isAllowedPort;
  } catch {
    return false;
  }
}

class PayloadTooLargeError extends Error {
  constructor() {
    super('Request payload exceeds 2 MB limit');
  }
}

async function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  return (raw ? JSON.parse(raw) : {}) as T;
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  payload: unknown,
  allowedOrigin?: string
): void {
  const headers: Record<string, string> = {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(payload));
}

function serveStaticFile(res: http.ServerResponse, staticDir: string, pathname: string): void {
  const staticRoot = path.resolve(staticDir);
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, SECURITY_HEADERS);
    res.end('Bad Request');
    return;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^[/\\]+/, '');
  let filePath = path.resolve(staticRoot, relativePath);

  // Strict directory containment check (prevents path traversal on Windows/POSIX)
  if (filePath !== staticRoot && !filePath.startsWith(staticRoot + path.sep)) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(staticRoot, 'index.html');
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, SECURITY_HEADERS);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
  });
  fs.createReadStream(filePath).pipe(res);
}

export async function startRainShadowServer(options: ServerOptions): Promise<RunningServer> {
  const store = new RainShadowStore(options.dbPath);
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 4177;

  let activePort = requestedPort;

  const server = http.createServer(async (req, res) => {
    try {
      // Defend against DNS Rebinding attacks
      if (!isAllowedHost(req.headers.host)) {
        sendJson(res, 403, { error: 'Forbidden host header' });
        return;
      }

      // Defend against Cross-Origin Data Exfiltration & CSRF from malicious browser tabs
      const origin = req.headers.origin;
      if (!isAllowedOrigin(origin, activePort)) {
        sendJson(res, 403, { error: 'Forbidden cross-origin request' });
        return;
      }

      const method = req.method ?? 'GET';
      const rawUrl = req.url ?? '/';
      if (/(?:\.\.|%2e%2e|%5c)/i.test(rawUrl)) {
        sendJson(res, 403, { error: 'Forbidden path sequence' });
        return;
      }
      const url = new URL(rawUrl, `http://${host}:${activePort}`);
      const pathname = url.pathname;

      if (method === 'OPTIONS') {
        const preflightHeaders: Record<string, string> = {
          ...SECURITY_HEADERS,
          'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        };
        if (origin) {
          preflightHeaders['Access-Control-Allow-Origin'] = origin;
          preflightHeaders['Vary'] = 'Origin';
        }
        res.writeHead(204, preflightHeaders);
        res.end();
        return;
      }

      // --- API Routes ---
      if (pathname === '/api/health' && method === 'GET') {
        sendJson(res, 200, { ok: true, dbPath: store.dbPath });
        return;
      }

      if (pathname === '/api/dashboard' && method === 'GET') {
        const settings = store.getSettings();
        const supplies = store.listSupplies();
        const members = store.listMembers();
        const beds = store.listGardenBeds();
        const playbooks = store.listPlaybooks();
        const runway = computeRunway(supplies, members, settings.rationingTier);
        const proactiveTasks = computeProactiveTasks(members, supplies, beds);
        const manualTasks = store.listManualTasks();
        const activity = store.listActivity(12);
        const knowledgeCount = store.listKnowledge().length;

        sendJson(res, 200, {
          settings,
          runway,
          proactiveTasks,
          manualTasks,
          playbooks,
          beds,
          activity,
          knowledgeCount,
          dbPath: store.dbPath,
        });
        return;
      }

      if (pathname === '/api/settings' && method === 'PATCH') {
        const body = await readJsonBody<Partial<AppSettings>>(req);
        const updated = store.saveSettings(body);
        sendJson(res, 200, updated);
        return;
      }

      // Supplies
      if (pathname === '/api/supplies' && method === 'GET') {
        sendJson(res, 200, store.listSupplies());
        return;
      }
      if (pathname === '/api/supplies' && method === 'POST') {
        const body = await readJsonBody<Partial<SupplyItem>>(req);
        const item: SupplyItem = {
          id: body.id || `sup-${Date.now()}`,
          name: String(body.name ?? 'Unnamed Item'),
          category: body.category ?? 'grain_legume',
          location: String(body.location ?? 'Home Pantry'),
          quantity: Number(body.quantity ?? 1),
          unit: String(body.unit ?? 'unit'),
          kcalPerUnit: Number(body.kcalPerUnit ?? 0),
          proteinGPerUnit: Number(body.proteinGPerUnit ?? 0),
          fatGPerUnit: Number(body.fatGPerUnit ?? 0),
          carbsGPerUnit: Number(body.carbsGPerUnit ?? 0),
          waterGallonsPerUnit: Number(body.waterGallonsPerUnit ?? 0),
          expiresAt: body.expiresAt || null,
          notes: String(body.notes ?? ''),
          updatedAt: new Date().toISOString(),
        };
        const saved = store.upsertSupply(item);
        store.logActivity(`Updated supply: ${saved.name} (${saved.quantity} ${saved.unit})`, 'supply');
        sendJson(res, 200, saved);
        return;
      }
      if (pathname.startsWith('/api/supplies/') && method === 'DELETE') {
        const id = decodeURIComponent(pathname.slice('/api/supplies/'.length));
        store.deleteSupply(id);
        sendJson(res, 200, { deleted: id });
        return;
      }

      // Household Members
      if (pathname === '/api/members' && method === 'GET') {
        sendJson(res, 200, store.listMembers());
        return;
      }
      if (pathname === '/api/members' && method === 'POST') {
        const body = await readJsonBody<Partial<HouseholdMember>>(req);
        const member: HouseholdMember = {
          id: body.id || `mem-${Date.now()}`,
          name: String(body.name ?? 'Household Member'),
          role: body.role ?? 'adult',
          dailyKcalTarget: Number(body.dailyKcalTarget ?? 2000),
          dailyWaterGallons: Number(body.dailyWaterGallons ?? 1.5),
          activityLevel: body.activityLevel ?? 'moderate',
          bloodType: String(body.bloodType ?? ''),
          allergies: String(body.allergies ?? ''),
          medications: String(body.medications ?? ''),
          chronicConditions: String(body.chronicConditions ?? ''),
          tetanusDate: String(body.tetanusDate ?? ''),
          emergencyContact: String(body.emergencyContact ?? ''),
          notes: String(body.notes ?? ''),
          updatedAt: new Date().toISOString(),
        };
        const saved = store.upsertMember(member);
        store.logActivity(`Updated household profile: ${saved.name}`, 'medical');
        sendJson(res, 200, saved);
        return;
      }
      if (pathname.startsWith('/api/members/') && method === 'DELETE') {
        const id = decodeURIComponent(pathname.slice('/api/members/'.length));
        store.deleteMember(id);
        sendJson(res, 200, { deleted: id });
        return;
      }

      // Manual tasks
      if (pathname === '/api/tasks' && method === 'POST') {
        const body = await readJsonBody<{
          id?: string;
          title: string;
          detail?: string;
          priority?: 'high' | 'medium' | 'low';
          completed?: boolean;
        }>(req);
        const id = body.id || `task-${Date.now()}`;
        store.upsertManualTask({ ...body, id });
        sendJson(res, 200, { id });
        return;
      }
      if (pathname.startsWith('/api/tasks/') && method === 'DELETE') {
        const id = decodeURIComponent(pathname.slice('/api/tasks/'.length));
        store.deleteManualTask(id);
        sendJson(res, 200, { deleted: id });
        return;
      }

      // Playbooks
      if (pathname === '/api/playbooks' && method === 'GET') {
        sendJson(res, 200, store.listPlaybooks());
        return;
      }
      if (pathname.startsWith('/api/playbooks/') && pathname.endsWith('/toggle') && method === 'POST') {
        const id = decodeURIComponent(pathname.slice('/api/playbooks/'.length, -'/toggle'.length));
        const body = await readJsonBody<{ completed: boolean }>(req);
        store.togglePlaybookStep(id, Boolean(body.completed));
        sendJson(res, 200, { id, completed: Boolean(body.completed) });
        return;
      }

      // Knowledge
      if (pathname === '/api/knowledge' && method === 'GET') {
        const q = url.searchParams.get('q') ?? '';
        const cat = url.searchParams.get('category') ?? '';
        const results = q ? store.searchKnowledge(q) : store.listKnowledge(cat || undefined);
        sendJson(res, 200, results);
        return;
      }
      if (pathname === '/api/knowledge' && method === 'POST') {
        const body = await readJsonBody<Partial<KnowledgeArticle>>(req);
        const article: KnowledgeArticle = {
          id: body.id || `note-${Date.now()}`,
          title: String(body.title ?? 'Personal Field Note'),
          category: body.category ?? 'personal',
          isFastCard: Boolean(body.isFastCard),
          summary: String(body.summary ?? ''),
          steps: Array.isArray(body.steps) ? body.steps : [],
          content: String(body.content ?? ''),
          sourceAttribution: String(body.sourceAttribution ?? 'Personal Vault'),
          license: String(body.license ?? 'Private / Local'),
          updatedAt: new Date().toISOString(),
        };
        const saved = store.upsertKnowledgeArticle(article);
        store.logActivity(`Saved knowledge note: ${saved.title}`, 'knowledge');
        sendJson(res, 200, saved);
        return;
      }

      // Recipes (stock-matched)
      if (pathname === '/api/recipes' && method === 'GET') {
        const matched = matchRecipesToStock(
          store.listRecipes(),
          store.listSupplies(),
          store.listGardenBeds()
        );
        sendJson(res, 200, matched);
        return;
      }

      // Garden
      if (pathname === '/api/garden' && method === 'GET') {
        sendJson(res, 200, store.listGardenBeds());
        return;
      }
      if (pathname === '/api/garden' && method === 'POST') {
        const body = await readJsonBody<Partial<GardenBed>>(req);
        const today = new Date().toISOString().slice(0, 10);
        const bed: GardenBed = {
          id: body.id || `bed-${Date.now()}`,
          name: String(body.name ?? 'New Bed'),
          bedType: body.bedType ?? 'raised',
          cropName: String(body.cropName ?? 'Kale'),
          plantFamily: String(body.plantFamily ?? 'Brassicaceae'),
          plantedAt: body.plantedAt || today,
          daysToMaturity: Number(body.daysToMaturity ?? 60),
          wateringIntervalDays: Number(body.wateringIntervalDays ?? 3),
          lastWateredAt: body.lastWateredAt || today,
          feedingIntervalDays: Number(body.feedingIntervalDays ?? 21),
          lastFedAt: body.lastFedAt || today,
          feedingNotes: String(body.feedingNotes ?? 'Compost top-dress'),
          companionCrops: String(body.companionCrops ?? ''),
          status: body.status ?? 'growing',
          notes: String(body.notes ?? ''),
        };
        const saved = store.upsertGardenBed(bed);
        store.logActivity(`Updated garden bed: ${saved.name} (${saved.cropName})`, 'garden');
        sendJson(res, 200, saved);
        return;
      }
      if (pathname.startsWith('/api/garden/') && pathname.endsWith('/action') && method === 'POST') {
        const id = decodeURIComponent(pathname.slice('/api/garden/'.length, -'/action'.length));
        const body = await readJsonBody<{ action: 'water' | 'feed' | 'harvest' }>(req);
        const beds = store.listGardenBeds();
        const target = beds.find((b) => b.id === id);
        if (!target) {
          sendJson(res, 404, { error: 'Bed not found' });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        if (body.action === 'water') {
          target.lastWateredAt = today;
          store.logActivity(`Watered ${target.cropName} in ${target.name}`, 'garden');
        } else if (body.action === 'feed') {
          target.lastFedAt = today;
          store.logActivity(`Fed ${target.cropName} in ${target.name}`, 'garden');
        } else if (body.action === 'harvest') {
          target.status = 'harvested';
          store.logActivity(`Harvested ${target.cropName} from ${target.name}`, 'garden');
        }
        sendJson(res, 200, store.upsertGardenBed(target));
        return;
      }
      if (pathname.startsWith('/api/garden/') && method === 'DELETE') {
        const id = decodeURIComponent(pathname.slice('/api/garden/'.length));
        store.deleteGardenBed(id);
        sendJson(res, 200, { deleted: id });
        return;
      }

      // Deterministic Tools
      if (pathname === '/api/tools/water-calc' && method === 'POST') {
        const body = await readJsonBody<{
          liters: number;
          bleachPercent: 5.25 | 6 | 8.25;
          isCloudy: boolean;
          elevationFeet?: number;
        }>(req);
        sendJson(
          res,
          200,
          calculateWaterPurification(
            Number(body.liters ?? 1),
            body.bleachPercent ?? 6,
            Boolean(body.isCloudy),
            Number(body.elevationFeet ?? 200)
          )
        );
        return;
      }

      if (pathname === '/api/tools/sanitation-calc' && method === 'POST') {
        const body = await readJsonBody<{
          people: number;
          days: number;
          highWaterTable?: boolean;
        }>(req);
        sendJson(
          res,
          200,
          calculateCommunitySanitation(
            Number(body.people ?? 20),
            Number(body.days ?? 30),
            Boolean(body.highWaterTable)
          )
        );
        return;
      }

      if (pathname === '/api/tools/chirp-lint' && method === 'POST') {
        const body = await readJsonBody<{ csv: string }>(req);
        sendJson(res, 200, lintChirpCsv(String(body.csv ?? ''), 128));
        return;
      }

      if (pathname === '/api/tools/chirp-fix' && method === 'POST') {
        const body = await readJsonBody<{ csv: string; options?: ChirpFixOptions }>(req);
        const result = fixChirpCsv(String(body.csv ?? ''), body.options ?? {}, 128);
        store.logActivity(
          `Auto-fixed CHIRP CSV (${result.changes.length} fix(es), ${result.lint.totalChannels} channels).`,
          'radio'
        );
        sendJson(res, 200, result);
        return;
      }

      // Static frontend fallback
      if (options.staticDir) {
        serveStaticFile(res, options.staticDir, pathname);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: err.message });
        return;
      }
      if (err instanceof SyntaxError) {
        sendJson(res, 400, { error: 'Invalid JSON request body' });
        return;
      }
      sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal server error' });
    }
  });

  await new Promise<void>((resolve) => server.listen(requestedPort, host, resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : requestedPort;
  activePort = port;

  return {
    server,
    store,
    port,
    url: `http://${host}:${port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
      store.close();
    },
  };
}

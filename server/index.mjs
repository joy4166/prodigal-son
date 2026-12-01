// server/index.mjs
// Single-process HTTP in-memory static server + GET /healthz + GET /api/leaderboard + WebSocket server.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { LeaderboardStore } from './leaderboard.mjs';
import { RoomManager } from './room-manager.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SHARED_DIR = path.join(ROOT_DIR, 'shared');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
});

function computeEtag(buffer) {
  const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);
  return `"${buffer.length.toString(16)}-${hash}"`;
}

function buildStaticCache() {
  /** @type {Map<string, { buffer: Buffer, contentType: string, etag: string }>} */
  const cache = new Map();

  const walkDir = (baseDir, urlPrefix) => {
    if (!fs.existsSync(baseDir)) return;
    const entries = fs.readdirSync(baseDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(baseDir, entry.name);
      const urlPath = `${urlPrefix}/${entry.name}`.replace(/\/+/g, '/');
      if (entry.isDirectory()) {
        walkDir(fullPath, urlPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const buffer = fs.readFileSync(fullPath);
        const etag = computeEtag(buffer);
        cache.set(urlPath, { buffer, contentType, etag });
      }
    }
  };

  walkDir(PUBLIC_DIR, '');
  walkDir(SHARED_DIR, '/shared');

  if (cache.has('/index.html')) {
    cache.set('/', cache.get('/index.html'));
  }

  return cache;
}

function tryResolveLazyAsset(urlPathname, cache) {
  let targetRoot = PUBLIC_DIR;
  let relUrl = urlPathname === '/' ? '/index.html' : urlPathname;

  if (relUrl.startsWith('/shared/')) {
    targetRoot = SHARED_DIR;
    relUrl = relUrl.slice('/shared'.length);
  }

  const safeRel = path.normalize(relUrl).replace(/^(\.\.(\/|\\|$))+/, '');
  const diskPath = path.resolve(targetRoot, `.${path.sep}${safeRel}`);
  if (!diskPath.startsWith(targetRoot)) {
    return null;
  }

  try {
    const stat = fs.statSync(diskPath);
    if (!stat.isFile()) return null;
    const ext = path.extname(diskPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const buffer = fs.readFileSync(diskPath);
    const entry = { buffer, contentType, etag: computeEtag(buffer) };
    cache.set(urlPathname, entry);
    return entry;
  } catch {
    return null;
  }
}

export function createGameServer({
  port = Number(process.env.PORT ?? 3000),
  host = '0.0.0.0',
  leaderboardPath,
  leaderboardStore,
} = {}) {
  const bootTimeMs = Date.now();
  const assetCache = buildStaticCache();
  const leaderboard =
    leaderboardStore ||
    new LeaderboardStore(leaderboardPath ? { filePath: leaderboardPath } : {});
  const roomManager = new RoomManager({ leaderboard });

  const httpServer = http.createServer((req, res) => {
    const method = req.method || 'GET';
    let pathname;
    try {
      const parsedUrl = new URL(req.url || '/', 'http://localhost');
      pathname = decodeURIComponent(parsedUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (pathname === '/healthz') {
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }
      const metrics = roomManager.getHealthMetrics();
      const rssMB = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;
      const uptimeSec = Math.floor((Date.now() - bootTimeMs) / 1000);
      const body = JSON.stringify({
        ok: true,
        activeRooms: metrics.activeRooms,
        connectedClients: metrics.connectedClients,
        dashboardSubscribers: metrics.dashboardSubscribers,
        tickDriftP99Ms: metrics.tickDriftP99Ms,
        rssMB,
        uptimeSec,
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(body),
      });
      if (method === 'HEAD') {
        res.end();
      } else {
        res.end(body);
      }
      return;
    }

    if (pathname === '/api/leaderboard') {
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }
      const body = JSON.stringify(leaderboard.getPayload());
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(body),
      });
      if (method === 'HEAD') {
        res.end();
      } else {
        res.end(body);
      }
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    if (pathname === '/favicon.ico' && !assetCache.has('/favicon.ico')) {
      res.writeHead(204);
      res.end();
      return;
    }

    const cached = assetCache.get(pathname) || tryResolveLazyAsset(pathname, assetCache);
    if (!cached) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const cacheControl =
      pathname === '/' || pathname.endsWith('.html')
        ? 'no-cache'
        : 'public, max-age=3600';

    if (req.headers['if-none-match'] === cached.etag) {
      res.writeHead(304, {
        ETag: cached.etag,
        'Cache-Control': cacheControl,
      });
      res.end();
      return;
    }

    res.writeHead(200, {
      'Content-Type': cached.contentType,
      'Content-Length': cached.buffer.length,
      ETag: cached.etag,
      'Cache-Control': cacheControl,
    });
    if (method === 'HEAD') {
      res.end();
    } else {
      res.end(cached.buffer);
    }
  });

  // perMessageDeflate: false prevents zlib CPU/memory overhead at 200 concurrent players
  const wss = new WebSocketServer({
    server: httpServer,
    perMessageDeflate: false,
    maxPayload: 8192,
  });

  wss.on('connection', (ws) => {
    roomManager.registerSocket(ws);
    ws.on('message', (data) => roomManager.handleRawMessage(ws, data));
    ws.on('close', () => roomManager.handleSocketClose(ws));
    ws.on('error', () => roomManager.handleSocketClose(ws));
  });

  return {
    httpServer,
    wss,
    roomManager,
    leaderboard,
    refreshStaticCache() {
      assetCache.clear();
      for (const [k, v] of buildStaticCache().entries()) {
        assetCache.set(k, v);
      }
    },
    listen(listenPort = port, listenHost = host) {
      roomManager.start();
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(listenPort, listenHost, () => {
          const addr = httpServer.address();
          const boundPort = typeof addr === 'object' && addr ? addr.port : listenPort;
          resolve(boundPort);
        });
      });
    },
    async close() {
      roomManager.stop();
      await leaderboard.flush().catch(() => {});
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          // ignore
        }
      }
      return new Promise((resolve) => {
        wss.close(() => {
          httpServer.close(() => resolve());
        });
      });
    },
  };
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const srv = createGameServer();
  srv.listen().then((boundPort) => {
    console.log(`[return-of-the-prodigal] Server listening on http://localhost:${boundPort}`);
  });

  const shutdown = () => {
    srv.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

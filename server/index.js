/**
 * Blissful Faraday — Standalone production server
 *
 * Serves:
 *   - /api/* routes (via shared api-handler)
 *   - Static files from dist/ (production build)
 *
 * Usage:  node server/index.js          (port 3000)
 *         PORT=4000 node server/index.js (custom port)
 */

import http from 'http';
import fs from 'fs';
import path from 'path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'url';
import { createApiHandler, getActiveDir, getPersonLibraryRoots, warmFlatListCache } from './api-handler.js';
import * as personDetector from './person-detector.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '..', 'dist');

const PORT = parseInt(process.env.PORT || '3000', 10);

// Load .env.local (gitignored) for deployment-specific settings (e.g. GALLERY_PUBLIC_URL)
const envLocalPath = path.resolve(__dirname, '..', '.env.local');
if (fs.existsSync(envLocalPath)) {
  for (const line of fs.readFileSync(envLocalPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

// ─── MIME types for static files ─────────────────────────────────────────

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.webp': 'image/webp',
  '.woff2':'font/woff2',
  '.woff': 'font/woff',
  '.ttf':  'font/ttf',
};

// ─── Static file serving ─────────────────────────────────────────────────

function serveStatic(req, res) {
  // Only handle GET/HEAD
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    res.end();
    return;
  }

  let urlPath = new URL(req.url, `http://${req.headers.host}`).pathname;

  // Default to index.html
  if (urlPath === '/') urlPath = '/index.html';

  const filePath = path.join(distDir, urlPath);
  const resolved = path.resolve(filePath);

  // Security: ensure resolved path is inside distDir
  const resolvedDist = path.resolve(distDir);
  const isInsideDist = resolved === resolvedDist || resolved.startsWith(resolvedDist + path.sep);
  if (!isInsideDist) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  // Serve file or SPA fallback
  if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    // html 必须每次回源校验，否则浏览器启发式缓存会拿到旧 hash 的 JS bundle；
    // /assets/ 下的产物带内容 hash，可放心长缓存
    const headers = { 'Content-Type': mime };
    // html / manifest / sw 必须回源校验，否则装了 PWA 的浏览器会长时间拿旧配置
    if (ext === '.html' || ext === '.webmanifest' || urlPath === '/sw.js') {
      headers['Cache-Control'] = 'no-cache';
    } else if (urlPath.startsWith('/assets/')) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    pipeline(fs.createReadStream(resolved), res).catch(err => console.warn('[Static stream]', err.message));
  } else {
    // SPA fallback — serve index.html for any unmatched path
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      if (req.method === 'HEAD') { res.end(); return; }
      pipeline(fs.createReadStream(indexPath), res).catch(err => console.warn('[Static stream]', err.message));
    } else {
      res.writeHead(404);
      res.end('Not found. Have you run `npm run build`?');
    }
  }
}

// ─── HTTP server ─────────────────────────────────────────────────────────

const apiHandler = createApiHandler();

const server = http.createServer((req, res) => {
  // API and userscript routes → handled by shared middleware
  if (req.url.startsWith('/api/') || req.url.startsWith('/userscripts/')) {
    apiHandler(req, res, () => {
      // Fallback: no API route matched
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Endpoint not found' }));
    });
    return;
  }

  // Everything else → static files
  serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Blissful Faraday] Server running on http://0.0.0.0:${PORT}`);
  console.log(`[Blissful Faraday] Scan directory: ${getActiveDir()}`);
  const personRoots = getPersonLibraryRoots();
  console.log(`[Person] 人像识别范围: ${personRoots.join(', ')}（各库根下账号；其它图集默认人像，不识别）`);
  personDetector.start(personRoots);
  // 存量补齐（启动 10 秒后触发）跑完后预热平铺检视缓存，首次打开不必等全库扫描
  setTimeout(() => { warmFlatListCache().catch(() => {}); }, 60000);
});

// ─── Graceful shutdown ───────────────────────────────────────────────────

function shutdown(signal) {
  console.log(`\n[Blissful Faraday] Received ${signal}. Shutting down gracefully...`);
  server.close(() => {
    console.log('[Blissful Faraday] Server closed.');
    process.exit(0);
  });
  // Force exit after 5s
  setTimeout(() => {
    console.error('[Blissful Faraday] Forced exit after shutdown timeout.');
    process.exit(1);
  }, 5000);
}

process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

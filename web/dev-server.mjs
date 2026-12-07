/**
 * Local harness that behaves like the deployed app: static files from public/, and every /api/* path
 * loaded from the same files Vercel runs as functions. Used to prove the split before deploying.
 *
 *   BOT_BASE_URL=http://127.0.0.1:3999 BOT_INBOX_URL=http://127.0.0.1:3998 BOT_API_TOKEN=... node dev-server.mjs
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 4000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const routes = {
  '/api/link/estado': './api/link/estado.js',
  '/api/link/parear': './api/link/parear.js',
  '/api/link/parear/reenviar': './api/link/parear/reenviar.js',
  '/api/link/modo': './api/link/modo.js',
  '/api/link/reiniciar': './api/link/reiniciar.js',
  '/api/inbox/estado': './api/inbox/estado.js',
  '/api/inbox/figurinha': './api/inbox/figurinha.js',
  '/api/inbox/arquivo': './api/inbox/arquivo.js',
  '/api/health': './api/health.js',
};

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  const target = routes[path];
  if (target) {
    try {
      const handler = (await import(new URL(target, import.meta.url).href)).default;
      await handler(req, res);
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ erro: 'dev-server', detail: String(error?.message || error) }));
    }
    return;
  }
  const file = path === '/' ? 'index.html' : path === '/inbox' ? 'inbox.html' : path.replace(/^\/+/, '');
  try {
    const data = await readFile(join(here, 'public', normalize(file)));
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`dev server on http://127.0.0.1:${port}`));

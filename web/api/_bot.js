/**
 * Shared proxy: a serverless function forwards the request to the bot process over HTTPS with the shared
 * token, and returns its answer unchanged. The token never reaches the browser.
 *
 * Two upstreams because the bot serves two pages, each with its own /estado:
 *   BOT_BASE_URL  - the link page server (QR / pairing code)
 *   BOT_INBOX_URL - the inbox server (send stickers)
 */

const LIMIT_BYTES = 4 * 1024 * 1024; // Vercel caps a function request body at 4.5 MB.

const base = name => (process.env[name] || '').trim().replace(/\/+$/, '');
const token = () => (process.env.BOT_API_TOKEN || '').trim();

function send(res, status, body, extra = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extra,
  });
  res.end(text);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMIT_BYTES) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {'link'|'inbox'} side which bot server to reach
 * @param {string} path path on that server, e.g. '/estado'
 * @param {string} method expected method
 */
export async function forward(req, res, side, path, method) {
  if (req.method !== method) {
    send(res, 405, { erro: 'method-not-allowed' }, { allow: method });
    return;
  }
  const upstream = base(side === 'link' ? 'BOT_BASE_URL' : 'BOT_INBOX_URL');
  if (!upstream) return send(res, 503, { erro: 'bot-not-configured', detail: `${side === 'link' ? 'BOT_BASE_URL' : 'BOT_INBOX_URL'} is not set` });
  const secret = token();
  if (!secret) return send(res, 503, { erro: 'bot-not-configured', detail: 'BOT_API_TOKEN is not set' });

  const query = new URL(req.url, 'http://x').search;
  const headers = { authorization: `Bearer ${secret}` };
  for (const name of ['content-type', 'x-nome']) {
    const value = req.headers[name];
    if (typeof value === 'string') headers[name] = value;
  }
  let body;
  try {
    if (method !== 'GET') body = await readBody(req);
  } catch (error) {
    return send(res, error.status || 400, { erro: 'body-rejected', detail: error.message });
  }

  const started = Date.now();
  try {
    const answer = await fetch(upstream + path + query, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(55_000),
    });
    const buffer = Buffer.from(await answer.arrayBuffer());
    res.writeHead(answer.status, {
      'content-type': answer.headers.get('content-type') || 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-bot-ms': String(Date.now() - started),
    });
    res.end(buffer);
  } catch (error) {
    const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    send(res, timeout ? 504 : 502, {
      erro: timeout ? 'bot-timeout' : 'bot-unreachable',
      detail: String(error?.message || error),
    });
  }
}

export const link = (path, method) => (req, res) => forward(req, res, 'link', path, method);
export const inbox = (path, method) => (req, res) => forward(req, res, 'inbox', path, method);

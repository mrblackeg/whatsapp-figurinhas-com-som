/** Tells the dashboard whether the Vercel side is configured, without revealing the values. */
export default function handler(req, res) {
  const has = name => !!((process.env[name] || '').trim());
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify({
    ok: has('BOT_BASE_URL') && has('BOT_INBOX_URL') && has('BOT_API_TOKEN'),
    BOT_BASE_URL: has('BOT_BASE_URL'),
    BOT_INBOX_URL: has('BOT_INBOX_URL'),
    BOT_API_TOKEN: has('BOT_API_TOKEN'),
  }));
}

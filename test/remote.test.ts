import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { createServer, type Server } from 'node:http';
import { apiToken, authorized, bindHost, remoteMode } from '../src/remote.js';
import { PAGE } from '../src/qr-page.js';
import { INBOX_PAGE } from '../src/inbox-page.js';

/** A throwaway server that applies the same rule the pages apply: bearer token, nothing else. */
function guardedServer(): Promise<{ server: Server; url: string }> {
  return new Promise(resolve => {
    const server = createServer((req, res) => {
      const ok = !apiToken() || authorized(req.headers);
      res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok }));
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

describe('remote access', () => {
  const before = { host: process.env.PAGE_HOST, token: process.env.BOT_API_TOKEN };
  const clean = () => {
    if (before.host === undefined) delete process.env.PAGE_HOST; else process.env.PAGE_HOST = before.host;
    if (before.token === undefined) delete process.env.BOT_API_TOKEN; else process.env.BOT_API_TOKEN = before.token;
  };
  after(clean);

  it('defaults to loopback and no token', () => {
    delete process.env.PAGE_HOST;
    delete process.env.BOT_API_TOKEN;
    assert.equal(bindHost(), '127.0.0.1');
    assert.equal(apiToken(), '');
    assert.equal(authorized({ authorization: 'Bearer anything' }), false, 'no token configured authorizes nobody');
  });

  it('reads PAGE_HOST and BOT_API_TOKEN', () => {
    process.env.PAGE_HOST = '0.0.0.0';
    process.env.BOT_API_TOKEN = 'secret-token';
    assert.equal(bindHost(), '0.0.0.0');
    assert.equal(authorized({ authorization: 'Bearer secret-token' }), true);
    assert.equal(authorized({ authorization: 'Bearer secret-toke' }), false);
    assert.equal(authorized({ authorization: 'secret-token' }), false);
    assert.equal(authorized({}), false);
    assert.equal(remoteMode(), true, 'public interface plus token is remote mode');
    process.env.PAGE_HOST = '127.0.0.1';
    assert.equal(remoteMode(), false, 'loopback stays local even with a token');
    clean();
  });

  it('rejects a request without the token when one is configured', async () => {
    process.env.BOT_API_TOKEN = 'page-token';
    const { server, url } = await guardedServer();
    try {
      const denied = await fetch(url);
      assert.equal(denied.status, 401);
      const allowed = await fetch(url, { headers: { authorization: 'Bearer page-token' } });
      assert.equal(allowed.status, 200);
    } finally {
      await new Promise<void>(done => server.close(() => done()));
      clean();
    }
  });

  it('page templates keep the marker the Vercel build replaces', () => {
    for (const [name, html] of [['link', PAGE], ['inbox', INBOX_PAGE]] as const) {
      assert.ok(html.includes('<!--API-->'), `${name} page lost its <!--API--> marker`);
      assert.ok(html.includes("window.__API || ''"), `${name} page does not read window.__API`);
    }
    assert.ok(PAGE.includes("API + '/estado'"), 'link page must call the API prefix');
    assert.ok(INBOX_PAGE.includes("API + '/arquivo"), 'inbox page must call the API prefix');
  });
});

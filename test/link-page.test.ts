import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePairingNumber, markConnected, setPairing, startQrPage, stopQrPage, type Pairing } from '../src/qr-page.js';

const PORT = 4157;
const base = `http://127.0.0.1:${PORT}`;
const asked: string[] = [];
let modeQr = 0;
let restarts = 0;
const sent: string[] = [];

const handlers = {
  pair: async (number: string): Promise<Pairing> => {
    asked.push(number);
    return { code: '48219037', number, expiresAt: Date.now() + 180_000 };
  },
  useQr: async () => { modeQr += 1; },
  restart: async () => { restarts += 1; },
  sendSticker: async (number: string) => {
    sent.push(number);
    if (number.length < 8) return { ok: false, erro: 'الرقم غير صحيح.' };
    if (number === '201000000000') return { ok: false, erro: 'هذا الرقم ليس على واتساب.' };
    return { ok: true, to: `…${number.slice(-3)}` };
  },
};

startQrPage(PORT, { handlers });
after(() => stopQrPage());

const estado = async () => (await fetch(`${base}/estado`)).json() as Promise<Record<string, any>>;
const post = async (path: string, body: unknown) => {
  const response = await fetch(`${base}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() as Record<string, any> };
};

test('link page: number parsing', () => {
  assert.equal(normalizePairingNumber('201096866415'), '201096866415');
  assert.equal(normalizePairingNumber('+20 109 686 6415'), '201096866415');
  assert.equal(normalizePairingNumber(' 20-109-686-6415 '), '201096866415');
  assert.equal(normalizePairingNumber('01096866415'), undefined, 'leading zero is not E.164');
  assert.equal(normalizePairingNumber('12345'), undefined, 'too short');
  assert.equal(normalizePairingNumber('abc'), undefined);
});

test('link page: serves the Arabic page and the estado shape', async () => {
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /dir="rtl"/);
    assert.match(html, /ربط واتساب بالبوت/);
    const state = await estado();
    assert.equal(state.connected, false);
    assert.equal(state.mode, 'qr');
    assert.equal(state.pairing, null);
});

test('link page: rejects a bad number, issues a code, resends and goes back to the QR', async () => {
  asked.length = 0;
    const bad = await post('/parear', { number: '01096866415' });
    assert.equal(bad.status, 400);
    assert.ok(String(bad.body.erro).length > 0);
    assert.equal(asked.length, 0, 'the handler is not called for an invalid number');

    const good = await post('/parear', { number: '+20 109 686 6415' });
    assert.equal(good.status, 200);
    assert.equal(good.body.code, '48219037');
    assert.deepEqual(asked, ['201096866415']);
    assert.equal((await estado()).mode, 'phone');

    const again = await post('/parear/reenviar', {});
    assert.equal(again.status, 200);
    assert.deepEqual(asked, ['201096866415', '201096866415'], 'resend reuses the same number');

    const back = await post('/modo', { mode: 'qr' });
    assert.equal(back.status, 200);
    assert.equal(modeQr, 1);
    const state = await estado();
    assert.equal(state.mode, 'qr');
    assert.equal(state.pairing, null);
});

test('link page: a pairing code in the state survives a reload', async () => {
    setPairing({ code: '12345678', number: '201096866415', expiresAt: Date.now() + 60_000 });
    const state = await estado();
    assert.equal(state.mode, 'phone');
    assert.equal(state.pairing.code, '12345678');
    assert.ok(state.pairing.expiresAt > Date.now());
});

test('link page: the reset button is on the page, with its confirmation', async () => {
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /إغلاق الجلسة وبدء واحدة جديدة/, 'reset button label');
    assert.match(html, /id="confirm"/, 'confirmation sheet');
    assert.match(html, /إغلاق الجلسة الحالية؟/, 'confirmation title');
    assert.match(html, /id="confirm-no"/, 'cancel button');
});

test('link page: closing the session reaches the handler from any state', async () => {
    const before = restarts;
    const answer = await post('/reiniciar', {});
    assert.equal(answer.status, 200);
    assert.equal(answer.body.ok, true);
    assert.equal(restarts, before + 1);
});

test('link page: connected state', async () => {
    markConnected();
    const state = await estado();
    assert.equal(state.connected, true);
    const refused = await post('/parear', { number: '201096866415' });
    assert.equal(refused.status, 409, 'no new pairing once connected');
});

test('link page: sending the last sticker to a number', async () => {
  const bad = await post('/enviar', { number: '123' });
  assert.equal(bad.status, 400);
  assert.match(String(bad.body.erro), /الرقم/);

  const unknown = await post('/enviar', { number: '201000000000' });
  assert.equal(unknown.status, 400);
  assert.match(String(unknown.body.erro), /واتساب/);

  const good = await post('/enviar', { number: '201096866415' });
  assert.equal(good.status, 200);
  assert.equal(good.body.ok, true);
  assert.equal(good.body.to, '…415');
  assert.deepEqual(sent, ['123', '201000000000', '201096866415']);
});

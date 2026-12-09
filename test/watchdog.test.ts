import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECK_MS, IDLE_MINUTES, watchdogAction } from '../src/watchdog.js';

const AGORA = 1_800_000_000_000;
const OCIO = 30 * 60_000;

test('vigia: reabre o bot mudo e, se reabrir não resolve, manda ler o QR de novo', () => {
  // Offline: o handler de "close" do socket já cuida; o vigia não se mete.
  assert.equal(watchdogAction({ online: false, lastEventAt: AGORA - OCIO * 4, silentReconnects: 0 }, AGORA, OCIO), 'ok');
  // Evento recente: tudo certo, mesmo depois de reaberturas.
  assert.equal(watchdogAction({ online: true, lastEventAt: AGORA - OCIO + 1, silentReconnects: 5 }, AGORA, OCIO), 'ok');
  // Conectado e sem nenhum evento há 30 minutos: reabre.
  assert.equal(watchdogAction({ online: true, lastEventAt: AGORA - OCIO, silentReconnects: 0 }, AGORA, OCIO), 'reconnect');
  assert.equal(watchdogAction({ online: true, lastEventAt: AGORA - OCIO * 2, silentReconnects: 2 }, AGORA, OCIO, 3), 'reconnect');
  // Três reaberturas seguidas sem nenhum evento: o problema é a sessão, não a rede.
  assert.equal(watchdogAction({ online: true, lastEventAt: AGORA - OCIO, silentReconnects: 3 }, AGORA, OCIO, 3), 'repair');
  // Limite configurável.
  assert.equal(watchdogAction({ online: true, lastEventAt: AGORA - OCIO, silentReconnects: 1 }, AGORA, OCIO, 1), 'repair');
});

test('vigia: tempo sem eventos e intervalo de checagem têm valores seguros', () => {
  assert.ok(IDLE_MINUTES >= 5, 'nunca menos de 5 minutos, senão um WhatsApp calmo reabriria à toa');
  assert.ok(IDLE_MINUTES <= 60, 'mais de uma hora de silêncio é tempo demais para ficar sem saber');
  assert.ok(CHECK_MS <= 2 * 60_000, 'a checagem precisa ser frequente o bastante para o aviso chegar rápido');
});

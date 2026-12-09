import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PACK_NAME, defaultStickerMeta } from '../src/sticker-meta.js';

test('nome do pacote: padrão é o dele e o .env continua mandando', () => {
  assert.equal(DEFAULT_PACK_NAME, 'حوده حمودي💋');
  assert.deepEqual(defaultStickerMeta({}), { packName: 'حوده حمودي💋', publisher: '' });
  // Variável definida vence o padrão (comportamento antigo, mantido).
  assert.deepEqual(defaultStickerMeta({ STICKER_PACK_NAME: 'Outro Nome', STICKER_PUBLISHER: 'Ana' }), { packName: 'Outro Nome', publisher: 'Ana' });
  // Vazia também vence: quem deixou STICKER_PACK_NAME= de propósito fica sem nome, como antes.
  assert.deepEqual(defaultStickerMeta({ STICKER_PACK_NAME: '', STICKER_PUBLISHER: '' }), { packName: '', publisher: '' });
});

test('nome do pacote: assistentes e .env.example não voltam ao nome antigo', () => {
  const arquivos = ['iniciar-mac-linux.sh', 'scripts/iniciar.ps1', '.env.example'];
  for (const arquivo of arquivos) {
    const texto = readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');
    assert.ok(texto.includes(DEFAULT_PACK_NAME), `${arquivo} precisa mostrar ${DEFAULT_PACK_NAME}`);
    assert.ok(!texto.includes('Criada por Dexter'), `${arquivo} ainda tem o nome antigo "Criada por Dexter"`);
  }
});

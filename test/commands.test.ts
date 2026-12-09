import test from 'node:test';
import assert from 'node:assert/strict';
import type { WAMessage } from '@whiskeysockets/baileys';
import { findMedia, messageText, parseCommand, phoneVariants } from '../src/commands.js';

test('ALLOWED_NUMBERS aceita número sem 55 e com ou sem o 9 da frente', () => {
  assert.deepEqual(phoneVariants('85 99999-8888'), ['5585999998888', '85999998888', '558599998888']);
  assert.deepEqual(phoneVariants('5511999998888'), ['5511999998888', '551199998888']);
  assert.deepEqual(phoneVariants('558599998888'), ['558599998888', '5585999998888']);
  assert.deepEqual(phoneVariants('551133334444'), ['551133334444']);
  assert.deepEqual(phoneVariants('14155550100'), ['14155550100']);
  assert.deepEqual(phoneVariants(''), []);
});

test('reconhece comandos e apelidos, ignorando maiúsculas', () => {
  assert.equal(parseCommand('!SOM'), 'som');
  assert.equal(parseCommand('!som engraçado'), 'som');
  assert.equal(parseCommand('!fig'), 'figurinha');
  assert.equal(parseCommand('!ajuda'), 'ajuda');
  assert.equal(parseCommand('som'), undefined);
  assert.equal(parseCommand(''), undefined);
});

test('atalho de uma letra para cada comando, com ! e com /', () => {
  const table: Record<string, string> = {
    m: 'som', s: 'figurinha', v: 'video', p: 'foto', r: 'roubar',
    h: 'ajuda', u: 'atualizar', e: 'erros', o: 'dono',
    j: 'entrar', l: 'sair', g: 'grupos', d: 'privado',
    c: 'painel', q: 'silenciar', a: 'ativar', x: 'soadm', t: 'auto', k: 'pacote',
  };
  for (const [letter, command] of Object.entries(table)) {
    assert.equal(parseCommand(`!${letter}`), command, `!${letter}`);
    assert.equal(parseCommand(`/${letter}`), command, `/${letter}`);
    assert.equal(parseCommand(`/${letter} algo`), command, `/${letter} com argumento`);
  }
  assert.equal(new Set(Object.values(table)).size, Object.keys(table).length, 'uma letra por comando, sem repetir');
  for (const alias of ['!ملصق', '!عادي', '!فيديو', '!صورة', '!تسمية', '!مساعدة', '!لوحة', '!كتم', '!تشغيل',
    '!مشرفين', '!تلقائي', '!حزمة', '!مجموعات', '!دخول', '!خروج', '!خاص', '!مالك', '!تحديث', '!أخطاء',
    '!f', '!fig', '!som', '!painel']) {
    assert.equal(parseCommand(`/${alias.slice(1)}`), parseCommand(alias), `/${alias.slice(1)} vale o mesmo que ${alias}`);
  }
});

test('acha o vídeo na própria mensagem, inclusive em mensagem temporária', () => {
  const message = { key: { id: 'A', remoteJid: 'x@s.whatsapp.net' },
    message: { ephemeralMessage: { message: { videoMessage: { caption: '!som', fileLength: 1000 } } } } } as WAMessage;
  assert.equal(findMedia(message)?.kind, 'video');
  assert.equal(findMedia(message)?.message, message);
});

test('acha o vídeo citado quando o comando é uma resposta', () => {
  const message = { key: { id: 'B', remoteJid: 'grupo@g.us' }, message: { extendedTextMessage: { text: '!som',
    contextInfo: { stanzaId: 'VIDEO', participant: 'y@s.whatsapp.net', quotedMessage: { videoMessage: { gifPlayback: true } } } } } } as WAMessage;
  const media = findMedia(message);
  assert.equal(messageText(message.message!), '!som');
  assert.equal(media?.kind, 'video');
  assert.equal(media?.gif, true);
  assert.equal(media?.message.key.id, 'VIDEO');
  assert.equal(media?.message.key.participant, 'y@s.whatsapp.net');
});

test('texto sem mídia não acha nada', () => {
  assert.equal(findMedia({ key: { id: 'C' }, message: { conversation: '!som' } } as WAMessage), undefined);
});

test('vídeo mandado como documento (com legenda) também vale', () => {
  const message = { key: { id: 'D', remoteJid: 'x@s.whatsapp.net' }, message: { documentWithCaptionMessage: { message: {
    documentMessage: { mimetype: 'video/mp4', caption: '!som', fileLength: 2000 } } } } } as WAMessage;
  const content = findMedia(message);
  assert.equal(content?.kind, 'video');
  assert.equal(parseCommand(messageText(message.message!.documentWithCaptionMessage!.message!)), 'som');
  const pdf = { key: { id: 'E' }, message: { documentMessage: { mimetype: 'application/pdf' } } } as WAMessage;
  assert.equal(findMedia(pdf), undefined);
});

test('trecho: lê início e intervalo em vários formatos', async () => {
  const { parseClip, parseTime, formatTime } = await import('../src/commands.js');
  assert.equal(parseTime('42'), 42);
  assert.equal(parseTime('42s'), 42);
  assert.equal(parseTime('0:42'), 42);
  assert.equal(parseTime('1:02:03'), 3723);
  assert.equal(parseTime('0:42.5'), 42.5);
  assert.equal(parseTime('0:75'), undefined);
  assert.equal(parseTime('abc'), undefined);
  assert.deepEqual(parseClip('!som 0:42 https://youtu.be/x'), { start: 42 });
  assert.deepEqual(parseClip('!som https://youtu.be/x 1:00-1:06'), { start: 60, seconds: 6 });
  assert.deepEqual(parseClip('!som inteiro 0:10'), { start: 10 });
  // Intervalo com espaço (o jeito que ele pediu: "0:00 0:30"), com a palavra no meio ou com a barra.
  assert.deepEqual(parseClip('!ملصق 0:00 0:30 https://vt.tiktok.com/ZSGRp5xyK'), { start: 0, seconds: 30 });
  assert.deepEqual(parseClip('!ملصق https://vt.tiktok.com/ZSGRp5xyK 0:05 0:15'), { start: 5, seconds: 10 });
  assert.deepEqual(parseClip('!ملصق 0:05 إلى 0:15'), { start: 5, seconds: 10 });
  assert.deepEqual(parseClip('!ملصق 0:05 - 0:15'), { start: 5, seconds: 10 });
  assert.deepEqual(parseClip('!ملصق ٠:٠٥ ٠:١٥'), { start: 5, seconds: 10 });
  assert.deepEqual(parseClip('!ملصق 0:00 30'), { start: 0, seconds: 30 });
  assert.deepEqual(parseClip('!ملصق 0:42 المقطع 2'), { start: 42 }, 'número solto depois não vira fim do trecho');
  assert.ok('error' in (parseClip('!ملصق 0:50 0:40') as object));
  assert.equal(parseClip('!som https://youtu.be/x'), undefined);
  assert.equal(parseClip('!som inteiro'), undefined);
  assert.ok('error' in (parseClip('!som 0:50-0:40') as object));
  assert.ok('error' in (parseClip('!som 9:99') as object));
  assert.equal(formatTime(42), '0:42');
  assert.equal(formatTime(3723), '1:02:03');
});

test('atalho de uma letra com link: mesmo caminho do comando completo', async () => {
  const { parseCommand: cmd, parseClip, clipLength, findMessageLink } = await import('../src/commands.js');
  const { findLink } = await import('../src/link-download.js');
  const link = 'https://vt.tiktok.com/ZSGRp5xyK/';
  // O que ele escreve no WhatsApp: atalho com link, atalho com trecho, e o comando completo — nas duas ordens.
  const pedidos: [string, string, unknown][] = [
    [`!s ${link}`, 'figurinha', undefined],
    [`/s ${link}`, 'figurinha', undefined],
    [`!عادي ${link}`, 'figurinha', undefined],
    [`!ملصق ${link}`, 'som', undefined],
    [`/m ${link}`, 'som', undefined],
    [`!s 0:00 0:10 ${link}`, 'figurinha', { start: 0, seconds: 10 }],
    [`/m 0:00 0:30 ${link}`, 'som', { start: 0, seconds: 30 }],
    [`!ملصق 0:00 0:30 ${link}`, 'som', { start: 0, seconds: 30 }],
    [`${link} !s`, 'figurinha', undefined],
    [`${link} /m 0:05 0:15`, 'som', { start: 5, seconds: 10 }],
  ];
  for (const [text, command, clip] of pedidos) {
    assert.equal(cmd(text), command, text);
    assert.equal(findLink(text)?.url, link, text);
    assert.deepEqual(parseClip(text), clip, text);
  }
  // A mensagem chega como texto ou legenda: o link tem de ser encontrado no corpo dela.
  const texto = { key: { id: 'T1' }, message: { conversation: `/s ${link}` } } as WAMessage;
  const legenda = { key: { id: 'T2' }, message: { videoMessage: { caption: `/m 0:00 0:30 ${link}` } } } as WAMessage;
  assert.equal(findMessageLink(texto)?.url, link);
  assert.equal(findMessageLink(legenda)?.url, link);
  // Mesma duração pedida, seja atalho ou comando completo.
  assert.equal(clipLength(cmd(`/m 0:00 0:30 ${link}`) as 'som', false, (parseClip(`/m 0:00 0:30 ${link}`) as { seconds: number }).seconds), 30);
  assert.equal(clipLength(cmd(`!s 0:00 0:10 ${link}`) as 'figurinha', false, (parseClip(`!s 0:00 0:10 ${link}`) as { seconds: number }).seconds), 10);
});

test('avisa quando um número do ALLOWED_NUMBERS foi tratado como brasileiro sem o 55', async () => {
  const { allowedNumberWarnings, assumedBrazilian } = await import('../src/commands.js');
  assert.equal(assumedBrazilian('79991234567'), true, 'russo sem +: parece brasileiro (DDD 79)');
  assert.equal(assumedBrazilian('11 99999-8888'), true);
  assert.equal(assumedBrazilian('5511999998888'), false);
  assert.equal(assumedBrazilian('14155550100'), false);
  const avisos = allowedNumberWarnings(['5511999998888', '79991234567', '4155550100', '14155550100']);
  assert.equal(avisos.length, 2);
  assert.match(avisos[0]!, /79991234567.*\+55 79 991234567.*رمز البلد/);
  assert.match(avisos[1]!, /4155550100.*\+55 41 55550100/);
  // Zero na frente (formato local) nunca casa com o número que o WhatsApp entrega: avisa no início.
  const zero = allowedNumberWarnings(['01096866415']);
  assert.equal(zero.length, 1);
  assert.match(zero[0]!, /يبدأ بصفر/);
  assert.equal(allowedNumberWarnings(['201096866415', '+201096866415', '5511999998888']).length, 0);
});

test('duração do pedido: vídeo enviado sai inteiro (até 30 s), link sai com 10 s, !fig até 10 s', async () => {
  const { clipLength } = await import('../src/commands.js');
  assert.equal(clipLength('som', true), 30, 'vídeo enviado com !som');
  assert.equal(clipLength('som', false), 10, '!som <link>');
  assert.equal(clipLength('som', false, 23), 23, '!som 0:42-1:05 <link>');
  assert.equal(clipLength('som', true, 5), 5, 'trecho curto pedido num vídeo enviado');
  assert.equal(clipLength('som', true, 90), 30, 'pedido acima do máximo');
  assert.equal(clipLength('figurinha', true), 10);
  assert.equal(clipLength('figurinha', false, 25), 10);
});

test('dica de trecho menor quando a figurinha longa sai travada', async () => {
  const { choppyNotice } = await import('../src/commands.js');
  // 30 s de vídeo de 30 fps que precisou descer para 5 quadros/s: avisa, sugerindo 10 s a partir do mesmo início.
  const aviso = choppyNotice({ fps: 5, sourceFps: 15, startSeconds: 0, clipSeconds: 30 });
  assert.match(aviso ?? '', /5 إطارًا في الثانية/);
  assert.match(aviso ?? '', /!ملصق 0:00-0:10/);
  assert.match(choppyNotice({ fps: 6, sourceFps: 15, startSeconds: 12, clipSeconds: 20 }, 30) ?? '', /!ملصق 0:42-0:52/);
  // Fluida o bastante, trecho já curto, ou o vídeo já tinha poucos quadros: não avisa.
  assert.equal(choppyNotice({ fps: 10, sourceFps: 15, clipSeconds: 30 }), undefined);
  assert.equal(choppyNotice({ fps: 5, sourceFps: 15, clipSeconds: 10 }), undefined);
  assert.equal(choppyNotice({ fps: 5, sourceFps: 5, clipSeconds: 30 }), undefined);
  assert.equal(choppyNotice({ clipSeconds: 30 }), undefined);
});

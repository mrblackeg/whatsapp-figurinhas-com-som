/**
 * Teste local sem WhatsApp: gera a figurinha e o áudio em ./saida
 *   npm run converter -- video.mp4 [--inteiro] [--trecho 0:42] [--trecho 0:42-0:47]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { choppyNotice, formatTime, parseClip } from './commands.js';
import { createAnimatedSticker } from './convert.js';
import { checkTools } from './ffmpeg.js';
import { defaultStickerMeta } from './sticker-meta.js';

const args = process.argv.slice(2);
const trechoIndex = args.indexOf('--trecho');
const trecho = trechoIndex >= 0 ? args[trechoIndex + 1] : undefined;
const file = args.find((a, i) => !a.startsWith('--') && (trechoIndex < 0 || i !== trechoIndex + 1));
if (!file) { console.error('الاستخدام: npm run converter -- مسار/الفيديو.mp4 [--inteiro] [--trecho 0:42 | 0:42-0:47]'); process.exit(1); }
const clip = trecho ? parseClip(`!ملصق ${trecho}`) : undefined;
if (clip && 'error' in clip) { console.error(clip.error.replace(/\*/g, '')); process.exit(1); }
const problems = await checkTools();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

const started = performance.now();
const result = await createAnimatedSticker(await readFile(file), {
  withAudio: true,
  fit: args.includes('--inteiro') ? 'inteiro' : 'cortar',
  meta: { packName: defaultStickerMeta().packName },
  startSeconds: clip?.start, maxSeconds: clip?.seconds,
});
const name = basename(file, extname(file));
await mkdir('saida', { recursive: true });
await writeFile(join('saida', `${name}.webp`), result.sticker);
const start = result.startSeconds ?? 0;
console.log(`ملصق: saida/${name}.webp — ${(result.sticker.length / 1024).toFixed(0)} كيلوبايت، ` +
  `مقطع ${formatTime(start)}–${formatTime(start + (result.clipSeconds ?? 0))} (${(result.durationMs / 1000).toFixed(2)} ث)، ${result.fps} إطارًا/ث`);
const choppy = choppyNotice(result);
if (choppy) console.log(`تنبيه:     ${choppy.replace(/\*/g, '')}`);
if (result.audio) {
  await writeFile(join('saida', `${name}.ogg`), result.audio);
  console.log(`الصوت:     saida/${name}.ogg — ${(result.audio.length / 1024).toFixed(0)} كيلوبايت${result.audioSilent ? ' (صامت)' : ''}`);
} else console.log(result.hasAudio ? `فشل الصوت: ${result.audioError?.message}` : 'الفيديو بلا صوت.');
console.log(`تم في ${((performance.now() - started) / 1000).toFixed(1)} ث.`);

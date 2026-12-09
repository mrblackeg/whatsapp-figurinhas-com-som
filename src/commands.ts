import { normalizeMessageContent, type proto, type WAMessage } from '@whiskeysockets/baileys';
import { DEFAULT_SECONDS, MAX_SECONDS, MAX_SOUND_SECONDS, type FitMode } from './convert.js';
import { findLink, type FoundLink } from './link-download.js';
import { stickerAudio } from './sound-sticker.js';

export type Command = 'som' | 'figurinha' | 'video' | 'foto' | 'roubar' | 'ajuda' | 'atualizar' | 'erros'
  | GroupOwnerCommand | GroupAdminCommand;
/** Só quem cuida do bot: entrar e sair de grupos, ver todos, conversas privadas. */
export type GroupOwnerCommand = 'entrar' | 'sair' | 'grupos' | 'privado' | 'dono';
/** Adms do grupo (dentro dele) e quem cuida do bot (também do privado, pelo número da lista). */
export type GroupAdminCommand = 'painel' | 'silenciar' | 'ativar' | 'soadm' | 'auto' | 'pacote';
export const GROUP_OWNER_COMMANDS: readonly Command[] = ['entrar', 'sair', 'grupos', 'privado', 'dono'];
export const GROUP_ADMIN_COMMANDS: readonly Command[] = ['painel', 'silenciar', 'ativar', 'soadm', 'auto', 'pacote'];
/** Comandos que fazem figurinha ou mexem numa (passam pela fila). */
export type MediaCommand = 'som' | 'figurinha' | 'video' | 'foto' | 'roubar';

const ALIASES: Record<string, Command> = {
  '!som': 'som', '!fs': 'som', '!figsom': 'som',
  '!fig': 'figurinha', '!figurinha': 'figurinha', '!f': 'figurinha', '!s': 'figurinha',
  '!video': 'video', '!vídeo': 'video', '!mp4': 'video', '!v': 'video',
  '!foto': 'foto', '!img': 'foto', '!imagem': 'foto', '!toimg': 'foto',
  '!roubar': 'roubar', '!renomear': 'roubar', '!take': 'roubar', '!rename': 'roubar', '!steal': 'roubar',
  '!ajuda': 'ajuda', '!help': 'ajuda', '!comandos': 'ajuda', '!menu': 'ajuda',
  '!dono': 'dono', '!owner': 'dono',
  '!atualizar': 'atualizar', '!update': 'atualizar',
  '!erros': 'erros', '!erro': 'erros', '!logs': 'erros',
  '!entrar': 'entrar', '!join': 'entrar',
  '!sair': 'sair', '!leave': 'sair',
  '!grupos': 'grupos',
  '!privado': 'privado',
  '!painel': 'painel', '!config': 'painel', '!configuracoes': 'painel', '!configurações': 'painel',
  '!silenciar': 'silenciar', '!bloquear': 'silenciar', '!mutar': 'silenciar', '!desligar': 'silenciar',
  '!ativar': 'ativar', '!liberar': 'ativar', '!desmutar': 'ativar', '!ligar': 'ativar',
  '!soadm': 'soadm', '!soadms': 'soadm', '!onlyadmins': 'soadm',
  '!auto': 'auto', '!autofig': 'auto', '!autofigurinha': 'auto',
  '!pacote': 'pacote', '!nomepacote': 'pacote',
  // Árabe: o conjunto principal de comandos. Os de português continuam valendo como apelidos.
  '!ملصق': 'som', '!صوت': 'som',
  '!عادي': 'figurinha', '!ملصق_عادي': 'figurinha',
  '!فيديو': 'video',
  '!صورة': 'foto',
  '!تسمية': 'roubar',
  '!مساعدة': 'ajuda', '!قائمة': 'ajuda',
  '!مالك': 'dono',
  '!تحديث': 'atualizar',
  '!أخطاء': 'erros',
  '!دخول': 'entrar',
  '!خروج': 'sair',
  '!مجموعات': 'grupos',
  '!خاص': 'privado',
  '!لوحة': 'painel',
  '!كتم': 'silenciar',
  '!تشغيل': 'ativar',
  '!مشرفين': 'soadm',
  '!تلقائي': 'auto',
  '!حزمة': 'pacote',
};

/**
 * Atalho de uma letra por comando, sem repetir letra: `!m`, `!s`, `!r`... Valem com `!` e com `/`.
 * O `!f` antigo continua valendo para a figurinha, junto do `!s`.
 */
export const SHORT_ALIASES: Record<string, Command> = {
  m: 'som', s: 'figurinha', v: 'video', p: 'foto', r: 'roubar',
  h: 'ajuda', u: 'atualizar', e: 'erros', o: 'dono',
  j: 'entrar', l: 'sair', g: 'grupos', d: 'privado',
  c: 'painel', q: 'silenciar', a: 'ativar', x: 'soadm', t: 'auto', k: 'pacote',
};

/** Prefixos aceitos: o de sempre (`!`) e a barra (`/`). */
export const COMMAND_PREFIXES = ['!', '/'] as const;

for (const [letter, command] of Object.entries(SHORT_ALIASES)) {
  for (const prefix of COMMAND_PREFIXES) ALIASES[prefix + letter] = command;
}
// O que já valia com `!` também vale com `/` (os nomes árabes, os portugueses e os atalhos).
for (const [alias, command] of Object.entries(ALIASES)) {
  if (alias.startsWith('!')) ALIASES['/' + alias.slice(1)] = command;
}

/** Palavras árabes que valem o mesmo que as palavras portuguesas já aceitas depois do comando. */
const KEYWORDS: Record<string, string> = {
  'تشغيل': 'on', 'تفعيل': 'on', 'نعم': 'sim',
  'إيقاف': 'off', 'تعطيل': 'off', 'لا': 'não',
  'كامل': 'inteiro', 'كاملة': 'inteiro',
  'الكل': 'todos',
  'جديد': 'novos', 'نشط': 'ativos', 'نشطة': 'ativos', 'مكتوم': 'silenciados', 'مكتومة': 'silenciados',
  'المالك': 'dono', 'صامت': 'calado', 'يرد': 'responde',
  'افتراضي': 'padrão', 'أسود': 'preto', 'عادي': 'normal',
};

/** Troca as palavras árabes pelas portuguesas equivalentes, para o resto do código seguir igual. */
export function normalizeKeywords(text: string): string {
  return text.split(/(\s+)/).map(token => KEYWORDS[token] ?? token).join('');
}

/**
 * Menu do !ajuda, no formato do WhatsApp: *negrito*, _itálico_, `código` e "> " para citação.
 * Curto e em blocos, para dar para bater o olho no celular.
 */
export const HELP_TEXT = [
  '🔊 *ملصقات بالصوت*',
  '',
  '🎬 `!ملصق` أو `/m` → فيديو أو GIF يصبح ملصقًا *بالصوت*',
  '🔗 `!ملصق 0:00 0:30` مع رابط تيك توك أو يوتيوب → ينزّل المقطع ويصنع منه ملصقًا',
  '🖼️ `!عادي` أو `/s` → صورة أو فيديو أو GIF يصبح ملصقًا',
  '🔁 `!فيديو` `/v` · `!صورة` `/p` → الملصق يصبح فيديو أو صورة',
  '✏️ `!تسمية` `/r` الاسم → يغيّر اسم الملصق',
  '_أرسل الأمر مع الوسائط، أو رُدّ به على الوسائط._',
  '',
  '',
  '📖 *المزيد:* `!مساعدة رابط` · `!مساعدة مقطع` · `!مساعدة حدود` · `!مساعدة اختصارات`',
].join('\n');

/** Linha a mais no menu para os adms do grupo. */
export const GROUP_ADMIN_MENU_LINE = '👑 *مشرف المجموعة:* `!لوحة` أو `/c` تضبط البوت هنا';
/** Linha a mais no menu para quem cuida do bot. */
export const OWNER_MENU_LINE = '🛠️ *المالك:* `!مالك` أو `/o` (لوحة) · `!مساعدة مالك` (كل الأوامر)';

/** Parte da ajuda que só aparece para quem cuida do bot (o próprio número do bot e o `ADMIN_NUMBERS`). */
export const ADMIN_HELP_TEXT = [
  '🛠️ *أوامر المالك*',
  '`!مالك` أو `/o` → لوحة: حالة البوت مع اختصارات',
  '`!تحديث` أو `/u` → يبحث عن إصدار جديد ويثبّته · `!تحديث إيقاف`/`تشغيل` → التلقائي',
  '`!أخطاء` أو `/e` → آخر الأخطاء · `!أخطاء a1b2c3` → تفاصيل خطأ واحد',
  '',
  '*المجموعات* 👥',
  '`!دخول` أو `/j` مع https://chat.whatsapp.com/... → أدخل المجموعة',
  '`!مجموعات` أو `/g` → كل المجموعات التي أنا فيها، مع اختصارات',
  '`!لوحة 3` `/c 3` · `!كتم 3` `/q 3` · `!تشغيل 3` `/a 3` · `!خروج 3` `/l 3` → المجموعة رقم 3',
  '`!كتم الكل` / `!تشغيل الكل`',
  '`!مجموعات` `/g` جديد مكتوم / نشط → كيف تبدأ المجموعات الجديدة',
  '`!مجموعات` `/g` المالك يرد / صامت → في المجموعات المكتومة، هل أرد عليك',
  '`!خاص` `/d` إيقاف / تشغيل → المحادثات الخاصة',
].join('\n');

/** Comandos de texto dos adms do grupo (o !painel faz o mesmo tocando nas opções). */
export const GROUP_ADMIN_HELP_TEXT = [
  '👑 *لِمشرفي المجموعة*',
  '`!لوحة` أو `/c` → لوحة المجموعة: اضغط على خيارات الاستطلاع',
  '`!كتم` `/q` / `!تشغيل` `/a` → أكتم أو أعود للرد هنا',
  '`!مشرفين` `/x` تشغيل / إيقاف → المشرفون فقط يستخدمون البوت هنا',
  '`!تلقائي` `/t` تشغيل / إيقاف → كل صورة أو GIF أو فيديو قصير يصبح ملصقًا',
  '`!حزمة` `/k` الاسم | المؤلف → اسم الملصقات المصنوعة هنا · `!حزمة افتراضي` يعود للوضع العادي',
].join('\n');

/** Tópicos do "!ajuda <tópico>": os detalhes que não cabem no menu curto. */
const HELP_TOPICS: Record<string, string> = {
  atalhos: [
    '⚡ *حرف واحد لكل أمر* (بالبادئة `!` أو `/`)',
    '`m` بالصوت · `s` عادي · `v` فيديو · `p` صورة · `r` تسمية',
    '`h` مساعدة · `c` لوحة · `q` كتم · `a` تشغيل · `x` مشرفين · `t` تلقائي · `k` حزمة',
    '`g` مجموعات · `j` دخول · `l` خروج · `d` خاص · `o` مالك · `u` تحديث · `e` أخطاء',
    '_مثال: `/m` مع فيديو يصنع ملصقًا بالصوت، و`!s` مع صورة يصنع ملصقًا عاديًا._',
  ].join('\n'),
  link: [
    '🔗 *مباشرة من الرابط*',
    '`!ملصق https://vm.tiktok.com/...` → ملصق بالصوت من تيك توك',
    '`!ملصق 0:00 0:30 https://vm.tiktok.com/...` → ينزّل أول 30 ثانية فقط ويصنع منها ملصقًا',
    '`!عادي https://www.tiktok.com/...` → ملصق عادي',
    '_يعمل مع TikTok و YouTube و Instagram و X (Twitter). ويمكن أيضًا الرد على رسالة فيها الرابط._',
    '_بدون تحديد نهاية المقطع: 10 ثوانٍ. وإذا كان الفيديو كبيرًا يُنزَّل المقطع المطلوب فقط._',
  ].join('\n'),
  trecho: [
    '✂️ *اختيار المقطع*',
    '`!ملصق 0:42` → يبدأ عند 0:42',
    '`!ملصق 0:42 1:05` → من 0:42 إلى 1:05 (حتى 30 ثانية بالصوت، 10 بدون صوت)',
    '`!ملصق 0:42-1:05` · `!ملصق 0:42 إلى 1:05` → نفس الشيء',
    '_ينطبق على الفيديو المرسل وعلى الرابط. الصيغ: 42 · 42s · 0:42 · 1:02:03 · ٠:٤٢._',
    '',
    '🔲 *الصورة كاملة*',
    '`!ملصق كامل` أو `!عادي كامل` → لا يقطع الأطراف',
  ].join('\n'),
  video: [
    '🔁 *من ملصق إلى فيديو أو صورة*',
    'رُدّ على ملصق بـ:',
    '`!فيديو` → فيديو (بالصوت إذا كان الملصق بصوت)',
    '`!صورة` → صورة',
    '_الخلفية بيضاء؛ للأسود استخدم_ `!فيديو أسود` _أو_ `!صورة أسود`.',
  ].join('\n'),
  limites: [
    '📏 *الحدود*',
    '⏱️ بالصوت حتى 30 ثانية · بدون صوت حتى 10 ثوانٍ · 📦 الملف حتى 16 ميغابايت',
    '',
    '*ماذا تعني التفاعلات*',
    '🕒 في الانتظار · ⏳ قيد التنفيذ · 🔊 بالصوت · ✅ جاهز · ❌ حدث خطأ',
  ].join('\n'),
  painel: GROUP_ADMIN_HELP_TEXT,
  dono: ADMIN_HELP_TEXT,
};
const TOPIC_ALIASES: Record<string, string> = {
  'اختصارات': 'atalhos', 'أحرف': 'atalhos', 'حروف': 'atalhos', atalho: 'atalhos', atalhos: 'atalhos', aliases: 'atalhos',
  links: 'link', youtube: 'link', tiktok: 'link', instagram: 'link', x: 'link', twitter: 'link',
  tempo: 'trecho', corte: 'trecho', inteiro: 'trecho',
  vídeo: 'video', foto: 'video', mp4: 'video',
  limite: 'limites', reações: 'limites', reacoes: 'limites',
  adm: 'painel', adms: 'painel', grupo: 'painel', grupos: 'painel',
  roubar: 'roubar', renomear: 'roubar',
  'رابط': 'link', 'مقطع': 'trecho', 'حدود': 'limites', 'لوحة': 'painel', 'مالك': 'dono', 'فيديو': 'video',
};

/**
 * Texto do "!ajuda": sem tópico, o menu curto (com a linha do !painel para adms e a do !dono para o dono);
 * com tópico ("!ajuda trecho"), os detalhes dele. "!ajuda dono" só para o dono.
 */
export function helpText(text: string, who: { owner: boolean; groupAdmin: boolean }): string {
  const asked = commandArgument(text)?.toLowerCase();
  const topic = asked ? TOPIC_ALIASES[asked] ?? asked : undefined;
  if (topic === 'roubar') return STEAL_HELP;
  if (topic && HELP_TOPICS[topic] && (topic !== 'dono' || who.owner)) return HELP_TOPICS[topic]!;
  return [HELP_TEXT, who.groupAdmin || who.owner ? GROUP_ADMIN_MENU_LINE : '', who.owner ? OWNER_MENU_LINE : ''].filter(Boolean).join('\n');
}

/** Explicação do !roubar, para quando usarem errado (sem responder a uma figurinha, ou sem o nome). */
export const STEAL_HELP = [
  '✏️ *كيف تسمّي ملصقًا*',
  '*رُدّ على الملصق* بالأمر والاسم الجديد:',
  '`!تسمية اسم الحزمة | اسمك`',
  '',
  'أمثلة:',
  '`!تسمية ملصقاتي | أحمد`',
  '`!تسمية ملصقات المجموعة` _(اسم الحزمة فقط)_',
  '',
  '_للرد: اضغط مطولًا على الملصق (على الحاسوب: زر الفأرة الأيمن) ثم اختر الرد._',
].join('\n');

/** Nome do pacote e autor no máximo deste tamanho (o WhatsApp corta nomes longos de qualquer jeito). */
export const MAX_STICKER_NAME = 60;

/** "!roubar Meu pacote | Ana" → { pack: 'Meu pacote', author: 'Ana' }. Sem nome do pacote → undefined. */
export function parseStealArgs(text: string): { pack: string; author?: string } | undefined {
  const rest = text.trim().replace(/^\S+\s*/, '');
  const clean = (value: string | undefined) => (value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_STICKER_NAME).trim();
  const [packPart, ...authorParts] = rest.split('|');
  const pack = clean(packPart), author = clean(authorParts.join('|'));
  if (!pack) return undefined;
  return author ? { pack, author } : { pack };
}

/** Texto depois do comando ("!erros a1b2c3" → "a1b2c3"), ou undefined. */
export function commandArgument(text: string): string | undefined {
  return text.trim().split(/\s+/)[1];
}

export type UpdateAction = 'agora' | 'ligar' | 'desligar';

/** "!atualizar" → agora; "!atualizar off/desligar" → desligar; "!atualizar on/ligar" → ligar. */
export function parseUpdateAction(text: string): UpdateAction | undefined {
  const arg = commandArgument(text);
  if (!arg) return 'agora';
  const on = parseOnOff(arg);
  return on === undefined ? undefined : on ? 'ligar' : 'desligar';
}

/** "on"/"ligar"/"sim" → true; "off"/"desligar"/"não" → false; outra coisa → undefined. */
export function parseOnOff(arg: string | undefined): boolean | undefined {
  const value = arg?.toLowerCase();
  if (!value) return undefined;
  if (['off', 'desligar', 'desativar', 'nao', 'não', 'false'].includes(value)) return false;
  if (['on', 'ligar', 'ativar', 'sim', 'true'].includes(value)) return true;
  return undefined;
}

/**
 * Quantos segundos usar no pedido.
 * - `!som` num vídeo ENVIADO, sem dizer o fim: o vídeo inteiro, até 30 s (quem manda um vídeo de 13 s quer os 13 s).
 * - `!som <link>` sem dizer o fim: 10 s (vídeo de link costuma ter minutos).
 * - Com o fim do trecho (`0:42-1:05`): o pedido, até 30 s com som.
 * - `!fig`: sempre até 10 s (limite da figurinha sem som).
 */
export function clipLength(command: 'som' | 'figurinha', uploaded: boolean, asked?: number): number {
  if (command !== 'som') return Math.min(MAX_SECONDS, asked ?? DEFAULT_SECONDS);
  return Math.min(MAX_SOUND_SECONDS, asked ?? (uploaded ? MAX_SOUND_SECONDS : DEFAULT_SECONDS));
}

/** Abaixo disso (quadros por segundo) a animação parece travada. */
export const CHOPPY_FPS = 6;

/**
 * Dica quando a figurinha saiu travada só porque é longa: para caber no limite (1 MB com som), o bot tirou quadros.
 * Não avisa se o vídeo já tinha poucos quadros ou se o trecho já é curto: aí um trecho menor não ajudaria.
 */
export function choppyNotice(
  result: { fps?: number; sourceFps?: number; startSeconds?: number; clipSeconds?: number }, startOffset = 0,
): string | undefined {
  const { fps, sourceFps, clipSeconds } = result;
  if (!fps || !clipSeconds || fps > CHOPPY_FPS || (sourceFps ?? Infinity) <= fps || clipSeconds <= DEFAULT_SECONDS + 0.5) return undefined;
  const start = startOffset + (result.startSeconds ?? 0);
  return `بقيت متقطعة (${fps} إطارًا في الثانية) لأنها طويلة: لأدخل في حد واتساب، حذفت بعض الإطارات. ` +
    `لتصبح أنعم، استخدم مقطعًا أقصر، مثل *!ملصق ${formatTime(start)}-${formatTime(start + DEFAULT_SECONDS)}*.`;
}

/** Trecho escolhido do vídeo, em segundos. */
export type Clip = { start: number; seconds?: number };

/** "42", "42s", "0:42", "1:02:03", "0:42.5" → segundos. */
export function parseTime(token: string): number | undefined {
  const t = token.trim().toLowerCase();
  if (/^\d+(?:[.,]\d+)?s?$/.test(t)) return Number(t.replace(/s$/, '').replace(',', '.'));
  if (!/^\d{1,2}(?::\d{1,2}){1,2}(?:[.,]\d+)?$/.test(t)) return undefined;
  const parts = t.replace(',', '.').split(':').map(Number);
  if (parts.slice(1).some(p => p >= 60)) return undefined;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

export function formatTime(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** Um horário do trecho: "42", "42s", "0:42", "1:02:03" e, junto, o intervalo num só pedaço ("0:42-0:47"). */
const TIME_LIKE = /^\d[\d:.,s]*(?:-\d[\d:.,s]*)?$/i;

/** Palavras que ficam entre o início e o fim do trecho: "0:42 إلى 0:47", "0:42 to 0:47". */
const CLIP_SEPARATORS = new Set(['-', '–', '—', '..', '...', '→', '>', 'to', 'ate', 'até', 'إلى', 'الى', 'ل', 'لـ', 'حتى']);

/** Dígitos árabes (٠١٢…) e persas (۰۱۲…) viram dígitos comuns, para a leitura ser uma só. */
export function westernDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) - (d >= '۰' ? 0x06f0 : 0x0660)));
}

/**
 * Lê o trecho pedido depois do comando: "0:42" (início) ou "0:42-0:47" / "0:42 0:47" / "0:42 إلى 0:47"
 * (início e fim). Ignora links e o "inteiro". Devolve uma mensagem de erro se o tempo estiver errado.
 */
export function parseClip(text: string): Clip | { error: string } | undefined {
  const tokens = westernDigits(text).split(/\s+/).slice(1).filter(t => t && !/^https?:\/\//i.test(t) && !/^!?inteiro$/i.test(t));
  const at = tokens.findIndex(t => TIME_LIKE.test(t));
  if (at < 0) return undefined;
  const timeLike = tokens[at]!;
  const [from, inlineTo] = timeLike.split('-');
  // Fim do trecho: no mesmo pedaço ("0:42-0:47") ou logo depois, com ou sem a palavra do meio ("0:42 إلى 0:47").
  let to = inlineTo;
  if (to === undefined) {
    let next = at + 1;
    if (tokens[next] && CLIP_SEPARATORS.has(tokens[next]!.toLowerCase())) next++;
    if (tokens[next] && TIME_LIKE.test(tokens[next]!)) to = tokens[next]!;
  }
  const start = parseTime(from!);
  if (start === undefined) return { error: `لم أفهم الوقت "${timeLike}". استخدم هكذا: *!ملصق 0:42* أو *!ملصق 0:42 0:47*.` };
  if (to === undefined) return { start };
  const end = parseTime(to);
  if (end === undefined || end <= start) return { error: `نهاية المقطع يجب أن تأتي بعد بدايته. مثال: *!ملصق 0:42 0:47*.` };
  return { start, seconds: end - start };
}

/**
 * O número parece brasileiro escrito sem o 55 (DDD + celular com 9, ou DDD + fixo)?
 * É um palpite: um número estrangeiro sem o código do país pode ter o mesmo formato
 * (ex.: Rússia 7 999…, EUA sem o 1). Por isso o bot avisa ao iniciar quando usa esse palpite.
 */
export function assumedBrazilian(raw: string): boolean {
  const d = raw.replace(/\D/g, '');
  return (d.length === 11 && d[2] === '9') || (d.length === 10 && /^[1-9]{2}[2-9]/.test(d));
}

/** Avisos para mostrar ao iniciar: números que o bot vai tratar como brasileiros sem o 55. */
export function allowedNumberWarnings(entries: string[]): string[] {
  const warnings = entries.filter(assumedBrazilian).map(entry => {
    const d = entry.replace(/\D/g, '');
    return `اعتبرت ${d} رقمًا برازيليًا (+55 ${d.slice(0, 2)} ${d.slice(2)}). ` +
      'إذا كان من بلد آخر، اكتبه مع رمز البلد (مثل 1 للولايات المتحدة، 20 لمصر).';
  });
  // Um número com zero na frente (formato local) nunca casa com o que o WhatsApp entrega (código do país + número):
  // o bot ficaria mudo para quem está na lista, sem dizer por quê.
  for (const entry of entries) {
    const digits = entry.replace(/\D/g, '');
    if (digits.startsWith('0'))
      warnings.push(`ALLOWED_NUMBERS: "${entry.trim()}" يبدأ بصفر، فلن يطابق أي مرسل: ` +
        'اكتبه بصيغة الدولة بلا صفر في الأول (مثل 201096866415 لمصر، 5511999998888 للبرازيل).');
  }
  return warnings;
}

/**
 * Formas aceitas de um número do `ALLOWED_NUMBERS`. Brasil: completa o 55 quando falta (DDD + número)
 * e aceita o celular com e sem o 9 da frente, porque o WhatsApp guarda muitos números antigos sem ele.
 */
export function phoneVariants(raw: string): string[] {
  const original = raw.replace(/\D/g, '');
  if (!original) return [];
  const digits = assumedBrazilian(original) ? `55${original}` : original;
  const variants = new Set([digits, original]);
  if (digits.startsWith('55')) {
    const ddd = digits.slice(2, 4), local = digits.slice(4);
    if (local.length === 9 && local.startsWith('9')) variants.add(`55${ddd}${local.slice(1)}`);
    if (local.length === 8 && /^[6-9]/.test(local)) variants.add(`55${ddd}9${local}`);
  }
  return [...variants];
}

/** Texto ou legenda da mensagem, já sem os embrulhos (temporária, visualização única etc.). */
export function messageText(content: proto.IMessage | undefined): string {
  const raw = (content?.conversation ?? content?.extendedTextMessage?.text ?? content?.imageMessage?.caption
    ?? content?.videoMessage?.caption ?? content?.documentMessage?.caption ?? '').trim();
  return normalizeKeywords(raw);
}

/**
 * O comando é o primeiro pedaço do texto ("!ملصق 0:00 0:30 <link>"). Se não for — porque o link veio antes,
 * por exemplo ("<link> !s") — procura um comando com prefixo no resto do texto. Quem escreve `!x` ou `/x`
 * quis aquele comando; sem isso a mensagem era descartada em silêncio e parecia que o bot estava fora do ar.
 */
export function parseCommand(text: string): Command | undefined {
  const tokens = text.trim().split(/\s+/);
  const direct = ALIASES[tokens[0]?.toLowerCase() ?? ''];
  if (direct) return direct;
  for (const token of tokens.slice(1)) {
    const found = ALIASES[token.toLowerCase()];
    if (found) return found;
  }
  return undefined;
}

/** Quantas letras trocar para ir de `a` a `b` (distância de edição, com troca de letras vizinhas contando 1). */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** Comandos que valem a sugestão "Quis dizer ...?" (os nomes principais, não os apelidos). */
const SUGGESTABLE = ['!som', '!fig', '!video', '!foto', '!roubar', '!ajuda', '!menu', '!painel', '!grupos', '!entrar', '!silenciar', '!ativar', '!pacote', '!auto', '!soadm', '!dono'];

/**
 * "!fgi" → "!fig": comando digitado quase certo (uma letra a mais, a menos, trocada ou fora de ordem).
 * Só para palavras de 3+ letras e bem parecidas, para não responder a comandos de outros bots do grupo.
 */
export function suggestCommand(text: string): string | undefined {
  const first = text.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? '';
  if (!/^[!/][a-zà-ú]{2,15}$/.test(first) || ALIASES[first]) return undefined;
  const samePrefix = `!${first.slice(1)}`;
  const close = SUGGESTABLE.filter(name => Math.abs(name.length - samePrefix.length) <= 1 && editDistance(samePrefix, name) === 1);
  return close.length === 1 ? `${first[0]}${close[0]!.slice(1)}` : undefined;
}

/** `!som inteiro` mantém o quadro todo (com bordas transparentes); o padrão corta para preencher. */
export function parseFit(text: string): FitMode {
  return text.toLowerCase().split(/\s+/).slice(1).some(t => t === 'inteiro' || t === '!inteiro') ? 'inteiro' : 'cortar';
}

/** contextInfo da mensagem (onde fica a mensagem citada, quando é uma resposta). */
function contextOf(content: proto.IMessage | undefined): proto.IContextInfo | null | undefined {
  return content?.extendedTextMessage?.contextInfo ?? content?.imageMessage?.contextInfo
    ?? content?.videoMessage?.contextInfo ?? content?.documentMessage?.contextInfo;
}

export type MediaSource = { kind: 'image' | 'video'; message: WAMessage; fileLength: number; gif: boolean };

function mediaOf(content: proto.IMessage | undefined): Omit<MediaSource, 'message'> | undefined {
  if (content?.videoMessage) return { kind: 'video', fileLength: Number(content.videoMessage.fileLength ?? 0), gif: !!content.videoMessage.gifPlayback };
  if (content?.imageMessage) return { kind: 'image', fileLength: Number(content.imageMessage.fileLength ?? 0), gif: false };
  // Vídeo ou imagem mandados "como documento" (sem compressão do WhatsApp).
  const doc = content?.documentMessage;
  const mime = doc?.mimetype ?? '';
  if (doc && (mime.startsWith('video/') || mime === 'image/gif'))
    return { kind: 'video', fileLength: Number(doc.fileLength ?? 0), gif: mime === 'image/gif' };
  if (doc && mime.startsWith('image/')) return { kind: 'image', fileLength: Number(doc.fileLength ?? 0), gif: false };
  return undefined;
}

/** Mídia da própria mensagem ou, se não houver, da mensagem citada. */
export function findMedia(message: WAMessage): MediaSource | undefined {
  const content = normalizeMessageContent(message.message);
  const own = mediaOf(content);
  if (own) return { ...own, message };
  const context = contextOf(content);
  const quotedContent = normalizeMessageContent(context?.quotedMessage);
  const quoted = mediaOf(quotedContent);
  if (!quoted || !context?.stanzaId) return undefined;
  return {
    ...quoted,
    message: {
      key: { remoteJid: message.key.remoteJid, id: context.stanzaId, participant: context.participant ?? undefined },
      message: quotedContent,
    },
  };
}

/** Vídeo mais longo que isso não vira auto-figurinha (a figurinha sem som tem até 10 s; vídeo longo só pesa na fila). */
export const AUTO_MAX_VIDEO_SECONDS = 15;

/**
 * Mídia para a auto-figurinha (!auto on): foto, GIF ou vídeo curto mandado NA PRÓPRIA mensagem (não citado).
 * Nunca a de visualização única (a pessoa mandou para ser vista uma vez, não para virar figurinha).
 */
export function autoStickerMedia(message: WAMessage): MediaSource | undefined {
  const raw = message.message;
  if (!raw || raw.viewOnceMessage || raw.viewOnceMessageV2 || raw.viewOnceMessageV2Extension) return undefined;
  const content = normalizeMessageContent(raw);
  if (content?.imageMessage?.viewOnce || content?.videoMessage?.viewOnce) return undefined;
  if (!content?.imageMessage && !content?.videoMessage) return undefined;
  const media = mediaOf(content);
  if (!media || media.fileLength > 16 * 1024 * 1024) return undefined;
  const seconds = content.videoMessage?.seconds ?? 0;
  if (media.kind === 'video' && seconds > AUTO_MAX_VIDEO_SECONDS) return undefined;
  return { ...media, message };
}

/** Link de TikTok/Instagram/YouTube/X no texto da mensagem ou, se não houver, na mensagem citada. */
export function findMessageLink(message: WAMessage): FoundLink | undefined {
  const content = normalizeMessageContent(message.message);
  const own = findLink(messageText(content));
  if (own) return own;
  return findLink(messageText(normalizeMessageContent(contextOf(content)?.quotedMessage)));
}

export type StickerSource = {
  /** A figurinha citada, pronta para baixar. */
  message: WAMessage;
  sticker: proto.Message.IStickerMessage;
  /** Áudio, se for figurinha com som. */
  audio?: proto.Message.IAudioMessage;
  animated: boolean;
  /** Figurinha "Lottie" (as animadas oficiais do WhatsApp): outro formato, que não dá para converter. */
  lottie: boolean;
};

/** Figurinha à qual a mensagem responde (para !video e !foto). */
export function findSticker(message: WAMessage): StickerSource | undefined {
  const context = contextOf(normalizeMessageContent(message.message));
  const quotedContent = normalizeMessageContent(context?.quotedMessage);
  const sticker = quotedContent?.stickerMessage;
  if (!sticker || !context?.stanzaId) return undefined;
  return {
    sticker,
    audio: stickerAudio(sticker),
    animated: !!sticker.isAnimated,
    lottie: !!sticker.isLottie || sticker.mimetype === 'application/was',
    message: {
      key: { remoteJid: message.key.remoteJid, id: context.stanzaId, participant: context.participant ?? undefined },
      message: quotedContent,
    },
  };
}

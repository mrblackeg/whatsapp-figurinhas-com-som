#!/usr/bin/env bash
# تهيئة البوت على أندرويد (Termux) أو على أي لينكس. شغّله من مجلد المشروع:
#   bash setup-termux.sh
# يتوقف عند أول خطأ ويقول بالعربية ما يجب فعله، ولا يكمل أبداً ببيئة ناقصة.
set -Eeuo pipefail
trap 'printf "\n\033[31mتوقّف السكربت عند: %s\033[0m\n" "$BASH_COMMAND" >&2' ERR

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }
die() { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

termux=0
if [ -n "${TERMUX_VERSION:-}" ] || [ -d /data/data/com.termux ]; then termux=1; fi

say "1/6 مكان المشروع"
# التخزين المشترك في أندرويد (/storage/emulated/0/...) لا يدعم الروابط الرمزية، وnpm يحتاجها في
# node_modules/.bin. نجرّب الرابط فعلياً بدل تخمين المسار، لأن أي نظام ملفات بلا روابط يفشل بنفس الطريقة.
probe="$PWD/.probe-symlink-$$"
mkdir -p "$probe" || die "تعذّر الكتابة في $PWD. انسخ المشروع إلى مجلد في ذاكرة التطبيقات ثم أعد السكربت."
if ln -s target "$probe/link" 2>/dev/null && [ -L "$probe/link" ]; then
  rm -rf "$probe"
  echo "  هذا المجلد يسمح بالروابط الرمزية"
else
  rm -rf "$probe"
  die "هذا المجلد لا يسمح بالروابط الرمزية: $PWD
أغلب الظن أنه في التخزين المشترك (/storage/emulated/0/...)، وهو لا يدعم الروابط، فيفشل npm بـ EACCES على node_modules/.bin.

انسخ المشروع إلى ذاكرة التطبيقات ثم أعد السكربت:

  mkdir -p \"\$HOME/whatsapp-figurinhas-com-som\" && cp -r \"$PWD\"/. \"\$HOME/whatsapp-figurinhas-com-som\"/
  cd \"\$HOME/whatsapp-figurinhas-com-som\" && bash setup-termux.sh

وإن أصررت على البقاء في التخزين المشترك، فهذا بديل ناقص:
  npm ci --ignore-scripts --no-bin-links
لن تُنشأ روابط node_modules/.bin، فيعمل npm start (لأنه يشغّل node مباشرة)، ويتعطل كل أمر يحتاج أداة محلية من node_modules مثل npm run converter (tsx)."
fi

say "2/6 حزم النظام"
if [ "$termux" = 1 ] && have pkg; then
  pkg update -y >/dev/null 2>&1 || printf '  تحذير: تعذّر تحديث قوائم الحزم، سأكمل بالموجود.\n'
  # libicu وnpm حزمتان منفصلتان في Termux: بدون libicu لا يعمل node أصلاً،
  # وبدون npm لا يوجد أمر npm (لا يأتي داخل حزمة nodejs-lts).
  pkg install -y nodejs-lts npm libicu ffmpeg git \
    || pkg install -y nodejs npm libicu ffmpeg git \
    || die "تعذّر تثبيت الحزم. شغّل: pkg update -y && pkg install -y nodejs-lts npm libicu ffmpeg git
ثم أعد: bash setup-termux.sh"
else
  echo "  ليس تيرماكس: أتخطى pkg. تأكد أن Node 22.12+ و FFmpeg و npm مثبتة."
fi

say "3/6 تشغيل Node فعلياً"
have node || die "node غير موجود على PATH. ثبّته ثم أعد السكربت."
node_out="$(node -v 2>&1)" || {
  printf '%s\n' "$node_out" | head -3
  case "$node_out" in
    *"libicu"*|*"CANNOT LINK EXECUTABLE"*)
      die "node لا يعمل: مكتبة ICU غير مطابقة.
السبب: نسخة node مثبتة لمكتبة ICU 79، والمثبتة على الجهاز أقدم.
عالجه بهذا الترتيب، وأعد السكربت بعد كل خطوة:

  pkg install -y libicu && node -v
  pkg upgrade -y && node -v
  apt-get install -y --reinstall libicu nodejs-lts && node -v

ثم: bash setup-termux.sh" ;;
    *)
      die "node لا يعمل. أصلح الخطأ أعلاه ثم أعد: bash setup-termux.sh" ;;
  esac
}
echo "  node $node_out"
node -e 'const [a,b]=process.versions.node.split(".").map(Number);
  if (a < 22 || (a === 22 && b < 12)) { console.error("  تحتاج Node 22.12 أو أحدث، عندك " + process.versions.node); process.exit(1); }' \
  || die "نسخة Node قديمة. ثبّت nodejs-lts ثم أعد: bash setup-termux.sh"
have npm || die "npm غير موجود. شغّل: pkg install -y npm، ثم أعد: bash setup-termux.sh"
echo "  npm $(npm -v 2>/dev/null || echo '?')"

if have ffmpeg && have ffprobe; then
  echo "  ffmpeg $(ffmpeg -version 2>/dev/null | head -1 | cut -d' ' -f3)"
  # الملصق المتحرك يحتاج libwebp_anim، والصوت يحتاج libopus. نسخة ناقصة تفشل عند أول تحويل.
  encoders="$(ffmpeg -hide_banner -encoders 2>/dev/null || true)"
  missing=""
  for e in libwebp_anim libopus; do
    grep -q "[[:space:]]$e[[:space:]]" <<<"$encoders" || missing="$missing $e"
  done
  if [ -n "$missing" ]; then
    die "نسخة ffmpeg هذه تفتقد:$missing ولن يصنع ملصقاً صوتياً.
شغّل: pkg install -y --reinstall ffmpeg
ثم أعد: bash setup-termux.sh"
  fi
  echo "  ffmpeg كامل (libwebp_anim و libopus موجودان)"
else
  die "ffmpeg أو ffprobe غير موجود على PATH. على Termux: pkg install -y ffmpeg
ثم أعد: bash setup-termux.sh"
fi

say "4/6 تبعيات المشروع"
# sharp و canvas يبنيان مكتبات أصلية لا تعمل على أندرويد، والبوت لا يحتاجهما:
# التثبيت يتخطى سكربتات البناء، والتحويل يستخدم ffmpeg النظام.
npm ci --ignore-scripts --no-audit --no-fund \
  || die "تعذّر تثبيت تبعيات المشروع.
جرّب: npm cache clean --force، ثم أعد: bash setup-termux.sh"

say "5/6 ملف الإعدادات"
if [ -f .env ]; then
  echo "  .env موجود بالفعل، لن ألمسه."
else
  cp .env.example .env
  # نضبط المفاتيح بـ node بدل sed: نفس السلوك على Termux ولينكس وماك.
  node -e '
    const fs = require("fs");
    const path = require("path");
    const home = process.env.HOME;
    const want = {
      AUTH_DIR: path.join(home, ".figurinhas", "sessao"),
      DATA_DIR: path.join(home, ".figurinhas", "dados"),
      PAGE_HOST: "127.0.0.1",
    };
    let t = fs.readFileSync(".env", "utf8");
    for (const [k, v] of Object.entries(want)) {
      const line = k + "=" + v;
      const re = new RegExp("^" + k + "=.*$", "m");
      t = re.test(t) ? t.replace(re, line) : t.replace(/\n?$/, "\n" + line + "\n");
    }
    fs.writeFileSync(".env", t);
  ' || die "تعذّر إنشاء .env. انسخه يدوياً: cp .env.example .env"
  echo "  أنشأت .env بقيم تناسب الهاتف (الجلسة والبيانات في ~/.figurinhas)."
fi
mkdir -p "$HOME/.figurinhas/sessao" "$HOME/.figurinhas/dados" || die "تعذّر إنشاء مجلد البيانات في ~/.figurinhas"

# الجلسة المحفوظة: إن كانت في مجلد المشروع (sessao/ أو الجلسة القديمة) ننقلها إلى المكان الجديد،
# حتى لا يطلب البوت ربط واتساب من جديد بعد نقل المشروع.
dest="$HOME/.figurinhas/sessao/creds.json"
if [ -f "$dest" ]; then
  echo "  جلسة محفوظة موجودة في $HOME/.figurinhas/sessao وسيستخدمها البوت."
elif [ -f "./sessao/creds.json" ]; then
  cp -a ./sessao/. "$HOME/.figurinhas/sessao/" || die "تعذّر نسخ الجلسة المحفوظة إلى ~/.figurinhas/sessao"
  echo "  نقلت الجلسة المحفوظة من ./sessao إلى ~/.figurinhas/sessao، فلن يطلب البوت ربطًا جديدًا."
else
  echo "  لا جلسة محفوظة بعد: سيعرض البوت رمز QR عند التشغيل، وبعد الربط تُحفظ الجلسة في ~/.figurinhas/sessao."
fi

say "6/6 تمّت التهيئة."
cat <<'NEXT'
الخطوة التالية:

  termux-wake-lock      # مرة واحدة في كل جلسة، حتى لا يوقف أندرويد البوت
  npm start             # شغّل البوت واتركه يعمل

ثم افتح في متصفح الهاتف:

  http://127.0.0.1:3999

للتشغيل التلقائي بعد إعادة تشغيل الهاتف راجع docs/TERMUX.md.
NEXT

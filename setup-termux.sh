#!/usr/bin/env bash
# تهيئة البوت على أندرويد (Termux) أو على أي لينكس. شغّله من مجلد المشروع:
#   bash setup-termux.sh
set -euo pipefail

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

termux=0
if [ -n "${TERMUX_VERSION:-}" ] || [ -d /data/data/com.termux ]; then termux=1; fi

say "1/4 حزم النظام"
if [ "$termux" = 1 ] && have pkg; then
  pkg update -y >/dev/null 2>&1 || true
  pkg install -y nodejs-lts ffmpeg git || pkg install -y nodejs ffmpeg git
else
  echo "  ليس تيرماكس: أتخطى pkg. تأكد أن Node 22.12+ و FFmpeg مثبتان."
fi

say "2/4 Node و FFmpeg"
if ! have node; then echo "  Node غير مثبت."; exit 1; fi
node -e 'const [a,b]=process.versions.node.split(".").map(Number);
  if (a < 22 || (a === 22 && b < 12)) { console.error("  تحتاج Node 22.12 أو أحدث، عندك " + process.versions.node); process.exit(1); }'
echo "  node $(node -v)"

if have ffmpeg && have ffprobe; then
  echo "  ffmpeg $(ffmpeg -version 2>/dev/null | head -1 | cut -d' ' -f3)"
  # الملصق المتحرك يحتاج libwebp_anim، والصوت يحتاج libopus. نسخة ffmpeg الناقصة تفشل عند أول تحويل.
  encoders="$(ffmpeg -hide_banner -encoders 2>/dev/null || true)"
  missing=""
  for e in libwebp_anim libopus; do
    grep -q "[[:space:]]$e[[:space:]]" <<<"$encoders" || missing="$missing $e"
  done
  if [ -n "$missing" ]; then
    echo "  تحذير: نسخة ffmpeg هذه تفتقد:$missing"
    echo "  ثبّت ffmpeg كاملاً: pkg install -y ffmpeg  (وحذف أي نسخة قديمة)، ثم أعد هذا السكربت."
  else
    echo "  ffmpeg كامل (libwebp_anim و libopus موجودان)"
  fi
else
  echo "  تحذير: ffmpeg أو ffprobe غير موجود على PATH. على Termux: pkg install -y ffmpeg"
fi

say "3/4 تبعيات المشروع"
# sharp و canvas يبنيان مكتبات أصلية لا تعمل على أندرويد، والبوت لا يحتاجهما:
# التثبيت يتخطى سكربتات البناء، والتحويل يستخدم ffmpeg النظام.
npm ci --ignore-scripts --no-audit --no-fund

say "4/4 ملف الإعدادات"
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
  '
  echo "  أنشأت .env بقيم تناسب الهاتف (الجلسة والبيانات في ~/.figurinhas)."
fi
mkdir -p "$HOME/.figurinhas/sessao" "$HOME/.figurinhas/dados"

say "تمّت التهيئة."
cat <<'NEXT'
الخطوة التالية:

  termux-wake-lock      # مرة واحدة في كل جلسة، حتى لا يوقف أندرويد البوت
  npm start             # شغّل البوت واتركه يعمل

ثم افتح في متصفح الهاتف:

  http://127.0.0.1:3999

للتشغيل التلقائي بعد إعادة تشغيل الهاتف راجع docs/TERMUX.md.
NEXT

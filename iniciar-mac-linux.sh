#!/usr/bin/env bash
# Instala o que falta e liga o bot no macOS, no Linux ou no Termux (Android).
# Uso: abra o Terminal nesta pasta e rode:  bash iniciar-mac-linux.sh   (no Termux: bash iniciar-termux.sh)
# Para só preparar (sem ligar):            bash iniciar-mac-linux.sh --so-preparar
set -euo pipefail
cd "$(dirname "$0")"

passo() { printf '\n\033[36m>> %s\033[0m\n' "$1"; }
ok() { printf '   \033[32mOK: %s\033[0m\n' "$1"; }
erro() { printf '\n\033[31m%s\033[0m\n' "$1"; exit 1; }
tem() { command -v "$1" >/dev/null 2>&1; }

# Termux (Android): tem apt mas não tem sudo, e os pacotes se instalam com "pkg".
termux() { [ -n "${TERMUX_VERSION:-}" ] || [ -d /data/data/com.termux/files/usr ]; }

instalar() { # instalar <pacote-brew> <pacote-apt>
  if termux; then pkg install -y "$2"
  elif tem brew; then brew install "$1"
  elif tem apt-get; then sudo apt-get update && sudo apt-get install -y "$2"
  elif tem dnf; then sudo dnf install -y "$2"
  else erro "مش عارف أثبّت $1 على النظام ده. ثبّته بإيدك وشغّل السكربت تاني."; fi
}

echo '============================================='
echo '   ملصقات بالصوت لواتساب'
echo '============================================='

passo 'بشوف Node.js'
versao_ok() { tem node && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)'; }
if ! versao_ok; then
  if termux; then pkg install -y nodejs-lts
  elif tem brew; then brew install node; else
    erro "محتاج Node.js 22.12 أو أحدث. ثبّت نسخة LTS من https://nodejs.org (أو بـ nvm) وشغّل السكربت تاني."
  fi
  versao_ok || erro "Node.js اللي متثبت قديم. ثبّت نسخة LTS من https://nodejs.org."
fi
ok "Node.js $(node -v)"

passo 'بشوف FFmpeg'
# Lê a lista de encoders uma vez só e procura nela (sem "ffmpeg | grep -q": com pipefail, o grep fecha o cano
# antes de o ffmpeg terminar de escrever e a conferência falha mesmo com tudo instalado).
faltando=''
ffmpeg_ok() {
  faltando='ffmpeg'; tem ffmpeg || return 1
  faltando='ffprobe'; tem ffprobe || return 1
  local encoders e
  encoders="$(ffmpeg -hide_banner -encoders 2>/dev/null || true)"
  for e in libwebp_anim libwebp libopus libx264; do
    faltando="o encoder $e"
    grep -q "[[:space:]]$e[[:space:]]" <<<"$encoders" || return 1
  done
  faltando=''
}
if ! ffmpeg_ok; then instalar ffmpeg ffmpeg; fi
ffmpeg_ok || erro "ناقص في FFmpeg: $faltando. ثبّت FFmpeg كامل (بـ libwebp وlibopus وlibx264)."
ok 'FFmpeg كامل'

# yt-dlp (opcional): reserva para links do Instagram e do YouTube que os baixadores simples não conseguem.
# Fica velho rápido (os sites mudam), então é atualizado a cada abertura. Falhar aqui não impede o bot.
if ! tem yt-dlp; then
  if termux; then { pkg install -y python >/dev/null 2>&1 && pip install -q -U yt-dlp >/dev/null 2>&1; } || true
  elif tem brew; then brew install yt-dlp >/dev/null 2>&1 || true
  elif tem pipx; then pipx install yt-dlp >/dev/null 2>&1 || true; fi
else
  { yt-dlp -U || { tem brew && brew upgrade yt-dlp; } || { tem pipx && pipx upgrade yt-dlp; } || pip install -q -U yt-dlp; } >/dev/null 2>&1 || true
fi
if tem yt-dlp; then ok 'yt-dlp موجود'; else echo '   من غير yt-dlp (اختياري): لينكات إنستجرام وبعض لينكات يوتيوب ممكن تفشل. للتثبيت: pip install -U yt-dlp'; fi

passo 'بثبّت حزم البوت'
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  # No Termux os pacotes opcionais com código nativo (canvas, sharp) não compilam; o bot não precisa deles.
  if termux; then npm ci --no-audit --no-fund --omit=peer --ignore-scripts
  else npm ci --no-audit --no-fund; fi
  touch node_modules
fi
ok 'الحزم جاهزة'

passo 'بشوف الإعدادات (.env)'
if [ ! -f .env ]; then
  cp .env.example .env
  if [ "${1:-}" != "--so-preparar" ] && [ -t 0 ]; then
    read -r -p '   الاسم اللي هيظهر على الملصقات (Enter = "حوده حمودي💋"): ' nome
    if [ -n "${nome// }" ]; then
      node -e 'const fs=require("fs");fs.writeFileSync(".env",fs.readFileSync(".env","utf8").replace(/^STICKER_PACK_NAME=.*$/m,"STICKER_PACK_NAME="+process.argv[1]))' "$nome"
    fi
  fi
  ok '‏.env اتعمل (تقدر تغيّره بعدين من ملف .env)'
else
  ok '‏.env موجود بالفعل'
fi

if [ "${1:-}" = "--so-preparar" ]; then ok 'كله جاهز (البوت ماشتغلش)'; exit 0; fi

if termux; then
  # No mesmo celular não dá para escanear o QR da própria tela: conecta pelo código, com o número do bot.
  if [ ! -f sessao/creds.json ] && ! grep -q '^PAIRING_NUMBER=[0-9+]' .env && [ -t 0 ]; then
    passo 'إزاي تربط واتساب'
    echo '   لو واتساب البوت على الجهاز ده نفسه، اكتب رقمه (بكود الدولة) عشان الربط بكود مش QR.'
    read -r -p '   رقم البوت (Enter = ربط برمز QR، لو واتساب على جهاز تاني): ' numero
    numero="$(printf '%s' "$numero" | tr -cd '0-9')"
    if [ -n "$numero" ]; then
      node -e 'const fs=require("fs");let t=fs.readFileSync(".env","utf8");t=/^PAIRING_NUMBER=.*$/m.test(t)?t.replace(/^PAIRING_NUMBER=.*$/m,"PAIRING_NUMBER="+process.argv[1]):t.replace(/\n?$/,"\nPAIRING_NUMBER="+process.argv[1]+"\n");fs.writeFileSync(".env",t)' "$numero"
      ok 'هعرض كود تكتبه في واتساب'
    fi
  fi
  # Sem isso o Android pausa o Termux com a tela apagada e o bot para de responder.
  if tem termux-wake-lock; then termux-wake-lock; ok 'Termux مسموح له يشتغل والشاشة مقفولة'; fi
  passo 'بشغّل البوت'
  echo '   عشان تقفل البوت اضغط Ctrl + C. سيب Termux مفتوح في الخلفية.'
  npm start --silent
  exit $?
fi

passo 'بشغّل البوت'
[ -f sessao/creds.json ] || echo '   أول مرة المتصفح هيفتح برمز QR. على موبايل البوت: واتساب > الإعدادات > الأجهزة المرتبطة > ربط جهاز.'
echo '   عشان تقفل البوت اضغط Ctrl + C.'
ABRIR_QR=true npm start --silent

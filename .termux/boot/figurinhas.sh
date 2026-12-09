#!/data/data/com.termux/files/usr/bin/sh
# Termux:Boot — شغّل البوت تلقائياً بعد إعادة تشغيل الهاتف.
# التثبيت: تطبيق Termux:Boot من F-Droid (ليس حزمة pkg)، افتحه مرة واحدة،
# ثم انسخ هذا الملف إلى ~/.termux/boot/ واجعله قابلاً للتنفيذ: chmod +x
# عدّل المسار أدناه إذا كان مجلد المشروع في مكان آخر.
: "${PREFIX:=/data/data/com.termux/files/usr}"
export PATH="$PREFIX/bin:$PATH"

# بدون قفل الاستيقاظ يوقف أندرويد العملية عند إطفاء الشاشة.
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock

LOG="$HOME/.figurinhas/boot.log"
mkdir -p "$HOME/.figurinhas"

for dir in "$HOME/whatsapp-figurinhas-com-som" "$HOME/figurinhas"; do
  if [ -f "$dir/package.json" ]; then
    cd "$dir" || exit 0
    echo "--- $(date '+%Y-%m-%d %H:%M') بدء التشغيل" >> "$LOG"
    exec npm start >> "$LOG" 2>&1
  fi
done

echo "--- $(date '+%Y-%m-%d %H:%M') لم أجد مجلد المشروع. عدّل المسار داخل هذا الملف: $0" >> "$LOG"

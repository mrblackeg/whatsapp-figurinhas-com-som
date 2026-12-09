# التشغيل على أندرويد (Termux)

البوت يعمل داخل الهاتف: يستقبل رسائل واتساب، يحوّل الوسائط بـ ffmpeg، ويعرض صفحة الربط على
`http://127.0.0.1:3999` في متصفح الهاتف نفسه. لا يحتاج حاسوبًا ولا نفقًا.

## 1. ثبّت Termux
نزّل Termux من F-Droid: `https://f-droid.org/packages/com.termux/`
نسخة متجر Play قديمة ولا تعمل مع هذه الخطوات.

## 2. حدّث الحزم وثبّت المتطلبات
```bash
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts npm libicu ffmpeg git
node -v
```
يجب أن يظهر `v22.12` أو أحدث.

## 3. اجلب المشروع
المشروع يجب أن يكون في `$HOME` (ذاكرة التطبيقات)، **لا** في التخزين المشترك `/storage/emulated/0/...`:
ذلك الجزء من أندرويد لا يدعم الروابط الرمزية، فيفشل `npm ci` بخطأ `EACCES` على `node_modules/.bin`.
```bash
cd ~
git clone https://github.com/mrblackeg/whatsapp-figurinhas-com-som.git
cd whatsapp-figurinhas-com-som
```
وإن كان المشروع منسوخاً في التخزين المشترك، انقله أولاً:
```bash
mkdir -p "$HOME/whatsapp-figurinhas-com-som" && cp -r /storage/emulated/0/scripts/whatsapp-figurinhas-com-som/. "$HOME/whatsapp-figurinhas-com-som"/
cd "$HOME/whatsapp-figurinhas-com-som"
```

## 4. الإعداد مرة واحدة
```bash
bash setup-termux.sh
```
السكربت يثبّت الحزم، يثبّت تبعيات المشروع، وينشئ `.env` بالجلسة والبيانات في `~/.figurinhas`.

## 5. شغّل البوت
```bash
termux-wake-lock
npm start
```

## 6. اربط واتساب
افتح في متصفح الهاتف:
```bash
termux-open-url http://127.0.0.1:3999
```
ثم على واتساب في الهاتف: **الإعدادات › الأجهزة المرتبطة › ربط جهاز**، وامسح رمز QR.
لو أردت الربط برقم بدل الرمز: اختر «رقم الهاتف» في الصفحة واكتب رقم البوت.

## 7. امنع أندرويد من إيقاف البوت
```bash
termux-wake-lock
```
وأيضاً من إشعار Termux: اسحب الإشعار واضغط **Acquire wakelock**. بدونه يوقف النظام العملية عند إطفاء الشاشة.

ثم أوقف تحسين البطارية: **الإعدادات › التطبيقات › Termux › البطارية › غير مقيّد**. نفس الشيء لـ **Termux:Boot** إن ثبّته.
على شاومي/أوبو/فيفو/سامسونج أضف أيضاً: السماح بالتشغيل التلقائي (Autostart) وقفل التطبيق في قائمة المهام (القفل يمنع النظام من قتله).
`termux-wake-lock` موجود مع Termux نفسه؛ إن قال `command not found` نفّذ `pkg install termux-tools`.

## 8. شغّله تلقائياً بعد إعادة تشغيل الهاتف
Termux:Boot **تطبيق من F-Droid وليس حزمة داخل Termux** (لا يوجد شيء اسمه `pkg install termux-boot`).
1. نزّل **Termux:Boot** من F-Droid: `https://f-droid.org/packages/com.termux.boot/` — ومن نفس مصدر Termux عندك (F-Droid، لا Google Play) حتى يتوافق التوقيع.
2. افتح التطبيق مرة واحدة من أيقونته، ثم أوقف تحسين البطارية عنه.
3. انسخ سكربت التشغيل:
```bash
mkdir -p ~/.termux/boot
cp .termux/boot/figurinhas.sh ~/.termux/boot/
chmod +x ~/.termux/boot/figurinhas.sh
```
السكربت يشغّل `termux-wake-lock` ثم `npm start`، والسجل في `~/.figurinhas/boot.log`. جرّبه بإعادة تشغيل الهاتف مرة واحدة.

## 9. أين تُحفظ البيانات
- `~/.figurinhas/sessao` — جلسة واتساب. مثل تسجيل الدخول: لا تشاركها ولا تنسخها لجهاز آخر.
- `~/.figurinhas/dados` — الطلبات المعلقة، سجل الأخطاء، إعدادات المجموعات.
انسخ المجلدين قبل تغيير الهاتف، وإلا ستحتاج إلى ربط واتساب من جديد.

## 10. اختياري: افتحه للموقع على Vercel

## 11. البوت متصل ولا يرد
حصل مرة: العملية شغالة، والشاشة تقول «sessão registrada»، ورسائلك لا تصل. السبب أن اتصال واتساب يبقى «مفتوحاً» من الخارج بينما يموت من الداخل، فلا يصل حدث `close` ولا يعرف البوت أنه صار أصمّ.

الآن يوجد vigia يفحص كل دقيقة:
- إذا لم يصل أي حدث (رسالة، إشعار قراءة، حضور) منذ **15 دقيقة**، أو رأى أن الاتصال تحته انقطع، يعيد الفتح بنفسه ويطبع `أعيد فتح الاتصال` في السجل.
- إذا تكرر ذلك **3 مرات** دون أن تصل أي رسالة، فالمشكلة في الجلسة نفسها لا في الشبكة، فيطبع خطوات إعادة الربط (زر «جلسة جديدة» أو حذف مجلد الجلسة ثم مسح QR).

الأمر `/status` يعرض «آخر حدث منذ …» حتى تعرف إن كان البوت يسمع فعلاً. تقدر تغيّر مدة الصمت: `WATCHDOG_IDLE_MINUTES=10 npm start`.
هذا القسم اختياري تمامًا: للتجربة على الهاتف وحده افتح `http://127.0.0.1:3999` مباشرة ولا تحتاج نفقًا ولا Vercel.
الموقع على Vercel يحتاج عنوانًا عامًا يصل إلى الهاتف.
```bash
pkg install -y cloudflared
cloudflared tunnel --url http://127.0.0.1:3999
```
انسخ الرابط الذي يظهر (`https://...trycloudflare.com`). ثم في `.env`:
```
PAGE_HOST=0.0.0.0
BOT_API_TOKEN=ضع هنا سلسلة عشوائية طويلة
```
وفي Vercel: `BOT_BASE_URL` = رابط النفق، و`BOT_INBOX_URL` = نفق ثانٍ على المنفذ 3998، و`BOT_API_TOKEN` = نفس السلسلة.
أعد تشغيل البوت بعد تعديل `.env`.

## 11. لو ظهرت مشكلة
- **فشل `npm install` على sharp أو canvas**: متوقع، لا يعملان على أندرويد والبوت لا يحتاجهما. استخدم `npm ci --ignore-scripts` (السكربت يفعله تلقائياً).
- **`npm ci` يفشل بـ `EACCES` على `syscall symlink` لملف في `node_modules/.bin`**: المشروع في التخزين المشترك الذي لا يدعم الروابط الرمزية. انقله إلى `$HOME` (انظر الخطوة 3). البديل الناقص إن أصررت: `npm ci --ignore-scripts --no-bin-links`، وفيه يعمل `npm start` لكن أي أمر يستدعي أداة من `node_modules` (مثل `npm run converter`) لن يجدها.
- **`CANNOT LINK EXECUTABLE "node": library "libicui18n.so.79" not found`**: نسخة node تحتاج مكتبة ICU 79 والمثبتة أقدم. بهذا الترتيب حتى يعمل `node -v`:
```bash
pkg install -y libicu && node -v
pkg upgrade -y && node -v
apt-get install -y --reinstall libicu nodejs-lts && node -v
```
- **`ffmpeg not found`**: `pkg install ffmpeg`، أو ضع المسار في `.env` بـ `FFMPEG_PATH=/data/data/com.termux/files/usr/bin/ffmpeg`.
- **الصفحة لا تفتح**: تأكد أن البوت يعمل في Termux، وأن `PAGE_HOST=127.0.0.1` في `.env`.
- **البوت يتوقف عند إطفاء الشاشة**: راجع الخطوة 7.

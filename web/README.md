# تطبيق Vercel

صفحات ثابتة ووسطاء (serverless) لبوت الملصقات بالصوت. البوت نفسه عملية منفصلة شغالة على طول؛
شوف `../DEPLOY.md`.

```
public/index.html   بيتولد بـ `npm run build:web` (صفحة الربط)
public/inbox.html   بيتولد بـ `npm run build:web` (المدخل)
api/_bot.js         وسيط مشترك: بيبعت للبوت ومعاه الـ bearer token
api/link/*          /api/link/estado, /parear, /parear/reenviar, /modo
api/inbox/*         /api/inbox/estado, /figurinha, /arquivo
api/health.js       بيقول إذا كانت المتغيرات الثلاثة متظبطة
dev-server.mjs      بيشغّل نفس المعالجات محليًا، من غير حساب Vercel
```

متغيرات البيئة: `BOT_BASE_URL` و`BOT_INBOX_URL` و`BOT_API_TOKEN`.

```bash
npm run build:web    # من جذر المشروع: يعيد توليد public/*.html
npx vercel deploy --prod --yes --token "$VERCEL_TOKEN"
```

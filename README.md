# المُسَمِّع
### شيخ يسمع حفظك للقرآن بصوتك — برواية ورش أصلاً، وبسائر روايات مجمع الملك فهد عند الطلب

تطبيق ويب (PWA) للهاتف، صوتيّ بالكامل، مبنيّ على **Gemini 3.8 Live**: يسكت على الصواب، ويقول «أعِد» عند الخطأ، ويحاورك في المعاني والقراءات وعلوم القرآن من مكتبتك في الشاملة، ويرافقك في الصلاة.

- **العنوان:** `https://musammi.benjelloun.dev` (Cloudflare Worker، يعمل والحاسوب مطفأ). يُفتح أول مرة بالرابط الخاص `/?k=ACCESS_KEY`.
- **الحاسوب:** `hifz.benjelloun.dev` (نفق Cloudflare المسمّى `hifz-warsh` → `server/index.js`) يخدم مكتبة الشاملة المحلية فقط (تفاسير غير ابن جُزَيّ، البدور الزاهرة، النشر، الإتقان).

## ١. كيف يعمل

شاشة واحدة: اضغط الوردة وتكلّم كما تكلّم شيخك. قل ما ستقرأ ثم اقرأ، واسأله عن الخطأ أو المعنى أو القراءات، أو قل «اختبرني»، أو «سأصلّي» قبل التكبير.

- **الروايات** (`client/src/live/riwayat.ts`): ورش (الافتراضية)، قالون، حفص، شعبة، الدوري، السوسي، البزي، قنبل — لكل رواية مصحفها وخطّها وعدّها وقائمة فروقها عن حفص ولونها. تُختار من الشارة أعلى الشاشة أو بالصوت أثناء الجلسة (أداة `set_riwaya`).
- **البيانات** (`scripts/build_riwayat.py` ← `data/riwayat/<key>/` من مجمع الملك فهد): `client/public/riwayat/<key>/{quran,surahs,mutashabihat,diff,to_hafs}.json` و`font.woff2`. `to_hafs.json` يحوّل رقم الآية في عدّ الرواية إلى رقم حفص (فهرس تفاسير الشاملة، والأرقام بالعدّ الكوفي).
- **التفسير:** ابن جُزَيّ مُصدَّر لكل الآيات (`scripts/export_tafsir.py` → `client/public/tafsir/ibn_juzay/`)، وغيره من الشاملة عبر الحاسوب.
- **الأدوات:** `open_mushaf`، `show_ayah`، `exam_question`، `tafsir`، `library_search` (البدور/النشر/الإتقان)، `set_riwaya`، `prayer_mode`، `past_sessions`.
- **التقطيع عند الوقف** (`pauses.ts`، `session.ts`): أدوار يدوية عند كل وقف (0.5 ث في التلاوة، 1.3 ث في الكلام، وقطع آليّ بعد 3 ث تلاوة متصلة). لا يُفتح الدور التالي قبل جواب النموذج، ولا أثناء تنفيذ أداة (فتحه يُلغي الجواب).
- **ترك الآيات:** `PositionTracker` يتبع موضعك في المصحف؛ إذا قفزت إلى ما بعده يُخبَر الشيخ صراحة فيقول «أعِد».
- **سرعة الشاملة:** `scripts/shamela_daemon.py` (يشغّله الخادم ويعيد تشغيله) يُبقي محرّك البحث حاضراً: البحث ~0.04 ث بدل 1.5–4 ث للأداة السطرية.
- **الجلسات:** تُحفظ في Cloudflare KV، ويسحبها الحاسوب إلى `sessions/` بـ `node scripts/pull_sessions.mjs`.
- **النشر:** `cd client && npm run build && cd .. && npx wrangler deploy`.

### اختبار حيّ
`test/live_check.ts` يشغّل الإعداد نفسه على الواجهة الحقيقية بصوت قارئ مسجَّل (`warsh` / `hafs` / `skip` / `voice`).

---

## ٢. متطلبات التشغيل المحلي

- Node.js >= 23
- مفتاح Gemini API صالح (`GEMINI_API_KEY`)

### خطوات التثبيت والتشغيل المحلي:

1. **استنساخ المستودع والدخول للمجلد:**
   ```bash
   cd /home/k/projects/hifz-warsh
   ```

2. **تثبيت الاعتماديات وبناء الواجهة (Node ≥ 23):**
   ```bash
   npm install
   cd client && npm install && npm run build && cd ..
   ```

3. **إعداد متغيرات البيئة:**
   قم بإنشاء ملف `.env` في المجلد الرئيسي:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ACCESS_KEY=random_secret   # لا تسجيل دخول: يُفتح التطبيق مرة بالرابط …/?k=ACCESS_KEY ثم يتذكّر الجهاز
   PORT=3000
   LIVE_MODEL=gemini-3.8-live
   ```
   - **العنوان الثابت:** `https://hifz.benjelloun.dev` عبر نفق Cloudflare المسمّى `hifz-warsh` (`~/.cloudflared/hifz-warsh.yml`، خدمة `hifz-warsh-tunnel`).
   - **التفسير:** أداة `tafsir` تقرأ من الشاملة المحلية (`/api/tafsir`): فهرس الآيات في `service/tafseer.db` (بأرقام حفص؛ التحويل من ورش في `data/warsh_to_hafs.json`).
   - **لا بحث ويب:** جلسة Live مع أداة googleSearch تُرفض في الطبقة المجانية (حصة صفر).
   - **فروق كل رواية عن حفص (الفرش):** `scripts/build_riwayat.py` يبني `client/public/riwayat/<key>/diff.json` (ورش ٤٦٤ كلمة، قالون ٧٢٧، شعبة ٣١٧، الدوري ٧٢٠، السوسي ٧٩٣، البزي ٤٩٥، قنبل ٤٨٨)، وتُرسل مع نص المقطع. والمتتبّع (`PositionTracker`) يقبل صيغة حفص عند هذه الكلمات لأن التفريغ يميل إلى حفص، لكنه لا يعدّها مطابقة تامة (فقد تكون خطأً حقيقياً).
   - **الجلسات:** تُحفظ على الحاسوب في `sessions/` عند «إنهاء» (وما كان محفوظاً في الهاتف يُرفع مرة واحدة).

4. **تشغيل الخادم:**
   ```bash
   node server/index.js
   ```
   افتح المتصفح على: `http://localhost:3000`
   أو من هاتفك المتصل بنفس الشبكة المحلية عبر: `http://<local-ip>:3000`

---

## ٣. الاختبارات

```bash
node test/verify_warsh_logic.js            # سلامة بيانات ورش والمتشابهات
client/node_modules/.bin/esbuild test/live_check.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/check.mjs
node /tmp/hw/check.mjs voice               # اختبار حيّ (يحتاج ملفات الصوت في /tmp/hw)
```

---

## ٤. خيارات الاستضافة والنشر (خالد: benjelloun.dev)

يمكن نشر التطبيق بعدة طرق متوافقة مع نطاقك `benjelloun.dev`:

### الخيار الأول: Cloudflare Pages + Worker (الموصى به)
- **الواجهة:** رفع مجلد `client/dist` على Cloudflare Pages تحت النطاق الفرعي (مثلاً: `warsh.benjelloun.dev`).
- **الخلفية:** (لم يُحدَّث `worker/index.ts` بعدُ لإقفال الإعداد في التصريح؛ الخادم المعتمد الآن `server/index.js`) نشر `worker/index.ts` عبر Wrangler إلى Cloudflare Workers ليتولى إصدار الـ Ephemeral Tokens:
  ```bash
  npx wrangler secret put GEMINI_API_KEY
  npx wrangler secret put APP_PASSWORD
  npx wrangler deploy
  ```

### الخيار الثاني: حاوية Docker / خادم VPS الخاص بك
- تشغيل التطبيق كاملاً (الواجهة + خادم Node.js) كحاوية Docker أو خدمة systemd واحدة خلف Nginx / Caddy مع شهادة SSL تلقائية:
  ```bash
  docker build -t hifz-warsh .
  docker run -d -p 3000:3000 --env-file .env --name hifz-warsh hifz-warsh
  ```

# الأمان — منارة V2

## المفاتيح
| المتغير | المكان | ملاحظة |
|---|---|---|
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | المتصفح (عام بطبيعته) | **يجب** تقييده بالنطاق وبالواجهات |
| `GOOGLE_MAPS_API_KEY` | الخادم فقط | لا بادئة NEXT_PUBLIC_ |
| `GEMINI_API_KEY` | الخادم فقط | لا بادئة NEXT_PUBLIC_ |

- لا يُعاد أي مفتاح في استجابات API. `/api/health` يعرض `present` و`length` فقط.
- `sanitize()` يحذف أي نص يشبه مفتاح Google (`AIza…`) أو `key=` أو روابط من رسائل الأخطاء قبل عرضها أو تسجيلها.
- لا مفاتيح في المستودع أو الـ ZIP أو التوثيق؛ `.env.example` بقيم فارغة، و`.gitignore` يستبعد `.env*`.

## ⚠️ تدوير المفتاح (موصى به)
ظهر مفتاح في لقطة شاشة سابقة. افعل التالي في Google Cloud Console ← APIs & Services ← Credentials:
1. أنشئ مفتاحًا جديدًا (أو «Regenerate key»).
2. ضعه في Vercel مكان القديم ثم Redeploy.
3. احذف/عطّل المفتاح القديم.
4. لمفتاح Gemini: Google AI Studio ← API keys، وإن كان ظهر في أي صورة فدوّره بنفس الطريقة.

## تقييد مفتاح المتصفح
- Application restrictions ← Websites:
  - `https://spatial-intelligence-iota.vercel.app/*`
  - (اختياري للتطوير) `http://localhost:3000/*`
- API restrictions: Maps JavaScript API، Places API (New) فقط.
- ملاحظة: مفاتيح Demo تُدار من Google ولا تسمح دائمًا بكل القيود؛ ما يتاح منها طبّقه.

## حماية التطبيق
- **رمز وصول اختياري**: `MANARAH_ACCESS_CODE` يحمي كل الصفحات وواجهات API (`src/proxy.ts`)؛ الكوكي `httpOnly`, `secure`, `sameSite=lax` ويحمل SHA-256 للرمز لا الرمز نفسه.
- **نفس المصدر**: واجهات API ترفض الطلبات القادمة من نطاقات أخرى (Origin/Referer).
- **حدود المعدل**: لكل IP في الدقيقة، وحد يومي لكل نسخة خادم (قابلة للضبط). ملاحظة: الحدود في الذاكرة لكل نسخة Serverless، فهي حماية أساسية لا مطلقة.
- **التحقق من المدخلات**: إحداثيات ضمن المدى، نصف قطر 200–5000 م، نشاط من القائمة، نصوص مقيدة الطول، حجم الطلب ≤ 400KB.
- **حقن التعليمات**: بيانات المنشآت تُمرر لـ Gemini كبيانات داخل `<data>` مع تعليمات صريحة بتجاهل أي أوامر بداخلها، ومخرجات الرؤى تُتحقق ببنية صارمة.
- لا `dangerouslySetInnerHTML`؛ Markdown المحلل يُعرض عبر react-markdown (بدون HTML خام).

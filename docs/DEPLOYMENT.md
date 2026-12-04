# النشر على Vercel (نفس المشروع ونفس الرابط)

الرابط: https://spatial-intelligence-iota.vercel.app — لا مشروع جديد ولا مستودع جديد.

## 1) احذف الملفات القديمة من GitHub يدويًا
هذه الملفات لم تعد مستخدمة في V2 ويجب حذفها (وإلا قد يفشل البناء لأنها تستورد ملفات محذوفة):
```
src/lib/mock.ts
src/lib/fallback.ts
src/lib/analyze.ts
src/lib/scoring.ts
src/lib/config.ts
src/lib/context.ts
src/lib/gemini.ts
src/lib/google.ts
src/components/App.tsx
src/components/Header.tsx
src/components/ControlPanel.tsx
src/components/ResultTabs.tsx
src/components/MapView.tsx
src/components/ChatPanel.tsx
src/components/CompareView.tsx
src/components/ReportView.tsx
src/app/api/analyze/route.ts
src/app/api/chat/route.ts
src/app/api/insights/route.ts
```
ملاحظة: `src/components/CompareView.tsx` و`ReportView.tsx` القديمان يُحذفان؛ الجديدان في `src/components/views/`.

## 2) ارفع ملفات V2
أسهل طريقة: في GitHub ← Add file ← Upload files، واسحب **محتوى** مجلد الـ ZIP (المجلدات `src`, `docs`, `tests` والملفات الجذرية). GitHub يستبدل الملفات الموجودة بنفس المسار.
لا ترفع: `node_modules`, `.next`, `.env*` (عدا `.env.example`).

## 3) متغيرات البيئة في Vercel (Settings ← Environment Variables)
| المتغير | مطلوب؟ | ملاحظة |
|---|---|---|
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | نعم | موجود — لا تغيّره |
| `GEMINI_API_KEY` | نعم | موجود — لا تغيّره |
| `GEMINI_MODEL` | لا | الافتراضي `gemini-3.8-flash` |
| `GOOGLE_MAPS_API_KEY` | لا | مفتاح خادم لـ Places (New) إن توفر مجانًا |
| `MANARAH_ACCESS_CODE` | موصى به | يحمي نسخة التطوير العامة برمز |
| `NEXT_PUBLIC_GOOGLE_MAP_ID` | لا | فارغ = DEMO_MAP_ID |
| باقي المتغيرات | لا | راجع `.env.example` |

بعد أي تغيير في المتغيرات: Deployments ← آخر نشر ← Redeploy.

## 4) التحقق بعد النشر
اتبع [`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md).

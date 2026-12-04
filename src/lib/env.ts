// قراءة متغيرات البيئة بشكل متسامح مع الأخطاء الشائعة عند لصقها في Vercel:
// مسافات زائدة، أسطر جديدة، أو علامات تنصيص حول القيمة.
export function cleanEnv(v: string | undefined | null): string {
  if (!v) return "";
  let s = v.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) s = s.slice(1, -1).trim();
  return s;
}

/** وصف آمن لقيمة متغير (بدون كشف المفتاح) لأغراض التشخيص */
export function describeEnv(raw: string | undefined) {
  const cleaned = cleanEnv(raw);
  return {
    present: !!cleaned,
    length: cleaned.length,
    looksLikeGoogleKey: /^AIza[0-9A-Za-z_-]{35}$/.test(cleaned),
    hadExtraWhitespaceOrQuotes: !!raw && raw !== cleaned,
  };
}

/** مفتاح المتصفح: يُقرأ وقت التشغيل من الخادم، مع بديل باسم غير عام */
export function browserMapsKeyAtRuntime(): { key: string; source: string } {
  const pub = cleanEnv(process.env["NEXT_PUBLIC_GOOGLE_MAPS_API_KEY"]);
  if (pub) return { key: pub, source: "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY (runtime)" };
  const alt = cleanEnv(process.env["GOOGLE_MAPS_BROWSER_KEY"]);
  if (alt) return { key: alt, source: "GOOGLE_MAPS_BROWSER_KEY (runtime)" };
  return { key: "", source: "none" };
}

/**
 * قيمة NEXT_PUBLIC_GOOGLE_MAP_ID:
 * - فارغة  ⇒ DEMO_MAP_ID (يدعم العلامات المتقدمة)
 * - "none" ⇒ وضع التوافق: خريطة تقليدية بدون Map ID وعلامات كلاسيكية
 */
export function mapIdAtRuntime(): string {
  return cleanEnv(process.env["NEXT_PUBLIC_GOOGLE_MAP_ID"]) || "DEMO_MAP_ID";
}

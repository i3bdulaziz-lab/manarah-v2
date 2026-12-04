// مؤشر الملاءمة المكانية — مؤشر استكشافي قابل للتفسير، وليس نموذجًا تنبؤيًا للاستثمار.
// لا يُحسب إلا عند توفر بيانات كافية، ولا يُفرض رقم لكل موقع.
import { activityById } from "./activities";
import { clamp } from "./geo";
import { competitorsOf, isHighRated, metricByKey } from "./stats";
import type { Dataset, StatsResult, Suitability, SuitabilityDimension } from "./types";

export const MIN_COMPETITORS = 3;
export const MIN_RATED = 3;
export const MIN_COMPLETENESS = 50;

/** مراجع التطبيع: قيم ثابتة لتحويل المؤشرات إلى 0–100، وليست معايير سوقية */
export const REF = {
  densityCeiling: 12, // منشأة/كم² — عندها تصبح درجة الكثافة صفرًا
  facilityDensityFull: 6, // مرفق/كم² — عندها تكتمل درجة المرافق
  transitFull: 4, // محطات — عندها تكتمل درجة الوصول
};

export const WEIGHTS = {
  competition: { w: 0.3, why: "الضغط التنافسي المباشر هو العامل الأكثر توفرًا وموثوقية في البيانات الحالية." },
  quality: { w: 0.25, why: "فجوة الجودة لدى المنافسين تشير إلى فرصة تميز قابلة للملاحظة." },
  surroundings: { w: 0.2, why: "المرافق المحيطة تدل على نشاط عمراني وتجاري حول الموقع." },
  dispersion: { w: 0.15, why: "بعد أقرب منافس يقلل التداخل المباشر على نفس العملاء." },
  access: { w: 0.1, why: "النقل العام عامل مساند في المدن السعودية، ووزنه أقل لاعتماد معظم الرحلات على السيارة." },
};

export function computeSuitability(d: Dataset, s: StatsResult): Suitability {
  const { label: P, singular: S } = activityById(d.activityId);
  const C = competitorsOf(d);
  const D = C;
  const rated = C.filter((r) => r.rating != null && (r.ratingCount ?? 0) > 0);
  const areaKm2 = Math.PI * (d.radiusM / 1000) ** 2;
  const reasons: string[] = [];
  const compOk = d.queries.filter((q) => q.purpose.startsWith("competitors")).some((q) => q.status.state === "ok" || q.status.state === "empty");
  const capped = d.queries.some((q) => q.purpose.startsWith("competitors") && q.capped);

  if (!compOk) reasons.push(`تعذر جلب بيانات ${P}.`);
  if (C.length < MIN_COMPETITORS) reasons.push(`عدد ${P} المرصودة أقل من ${MIN_COMPETITORS}؛ قلة النتائج لا تعني بالضرورة ضعف المنافسة.`);
  if (s.completeness.score < MIN_COMPLETENESS) reasons.push(`اكتمال البيانات ${s.completeness.score}% وهو أقل من الحد الأدنى ${MIN_COMPLETENESS}%.`);

  const dims: SuitabilityDimension[] = [];
  // 1) الضغط التنافسي
  const dDensity = D.length / areaKm2;
  const high = d.fields.rating ? C.filter(isHighRated).length : null;
  const compScore = 100 * clamp(1 - dDensity / REF.densityCeiling) * (high == null ? 1 : 1 - 0.4 * clamp(high / Math.max(1, D.length)));
  dims.push({
    key: "competition",
    label: "البيئة التنافسية",
    weight: WEIGHTS.competition.w,
    score: Math.round(compScore),
    rationale: `${dDensity.toFixed(1)} منشأة مطابقة/كم²${high != null ? `، منهم ${high} مرتفع التقييم` : ""}${capped ? " — بلغ المصدر حد النتائج، لذا قد تكون المنافسة أعلى" : ""}.`,
    why: WEIGHTS.competition.why,
  });
  // 2) فجوة الجودة
  const wr = metricByKey(s, "weighted_rating")?.value ?? null;
  const low = metricByKey(s, "low_rated_share")?.value ?? null;
  const qualityAvailable = d.fields.rating && rated.length >= MIN_RATED && wr != null;
  dims.push({
    key: "quality",
    label: "فجوة الجودة الملحوظة",
    weight: WEIGHTS.quality.w,
    score: qualityAvailable ? Math.round(100 * (0.6 * clamp((4.6 - wr!) / 1.0) + 0.4 * clamp((low ?? 0) / 100 / 0.5))) : null,
    rationale: qualityAvailable
      ? `التقييم الموزون ${wr!.toFixed(2)}، ونسبة من هم دون 4.0: ${low == null ? "غير متوفر" : low.toFixed(0) + "%"}.`
      : d.fields.rating
      ? `عدد ${P} ذات التقييم أقل من ${MIN_RATED}.`
      : "المصدر الحالي لا يوفّر التقييمات.",
    why: WEIGHTS.quality.why,
  });
  // 3) المرافق المحيطة
  const fac = metricByKey(s, "facilities_count")?.value ?? null;
  dims.push({
    key: "surroundings",
    label: "المرافق المحيطة",
    weight: WEIGHTS.surroundings.w,
    score: fac == null ? null : Math.round(100 * clamp(fac / areaKm2 / REF.facilityDensityFull)),
    rationale: fac == null ? "تعذر جلب بيانات المرافق." : `${fac} مرفق (${(fac / areaKm2).toFixed(1)}/كم²).`,
    why: WEIGHTS.surroundings.why,
  });
  // 4) التباعد
  const nearest = metricByKey(s, "nearest_competitor")?.value ?? null;
  dims.push({
    key: "dispersion",
    label: `التباعد عن أقرب ${S}`,
    weight: WEIGHTS.dispersion.w,
    score: nearest == null ? null : Math.round(100 * clamp(nearest / (0.25 * d.radiusM))),
    rationale: nearest == null ? `لم يُرصد أي ${S}.` : `أقرب ${S} على بعد ${Math.round(nearest)} م (المرجع: ربع نصف القطر = ${Math.round(0.25 * d.radiusM)} م).`,
    why: WEIGHTS.dispersion.why,
  });
  // 5) الوصول
  const tr = metricByKey(s, "transit_count")?.value ?? null;
  dims.push({
    key: "access",
    label: "الوصول بالنقل العام",
    weight: WEIGHTS.access.w,
    score: tr == null ? null : Math.round(100 * clamp(tr / REF.transitFull)),
    rationale: tr == null ? "تعذر جلب بيانات النقل العام." : `${tr} محطة في النطاق.`,
    why: WEIGHTS.access.why,
  });

  const missing = dims.filter((x) => x.score == null);
  if (missing.length > 1) reasons.push(`تعذر حساب ${missing.length} من أبعاد التقييم الخمسة: ${missing.map((m) => m.label).join("، ")}.`);

  if (reasons.length) return { status: "insufficient", total: null, band: null, reasons, dimensions: dims };

  // إعادة توزيع الأوزان على الأبعاد المتوفرة فقط (بُعد واحد مفقود كحد أقصى)
  const avail = dims.filter((x) => x.score != null);
  const wsum = avail.reduce((a, x) => a + x.weight, 0);
  const total = Math.round(avail.reduce((a, x) => a + (x.score! * x.weight) / wsum, 0));
  const band = total >= 70 ? "ملاءمة مرتفعة نسبيًا" : total >= 50 ? "ملاءمة متوسطة" : "ملاءمة منخفضة نسبيًا";
  return { status: "ok", total, band, reasons: missing.length ? [`حُسب المؤشر بدون بُعد «${missing[0].label}» وأعيد توزيع وزنه.`] : [], dimensions: dims };
}

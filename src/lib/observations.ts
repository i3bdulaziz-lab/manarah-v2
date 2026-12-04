// ملاحظات آلية وصفية مبنية على قواعد ثابتة من المؤشرات — تعمل بدون الذكاء الاصطناعي.
// كل ملاحظة تصف رقمًا محسوبًا ولا تستنتج طلبًا أو ربحية.
import { metricByKey } from "./stats";
import type { Analysis, EvidenceItem } from "./types";

export function ruleObservations(a: Analysis): EvidenceItem[] {
  const v = (k: string) => metricByKey(a.stats, k)?.value ?? null;
  const out: EvidenceItem[] = [];
  const n = v("competitors_detected");
  const direct = v("competitors_direct");
  if (n != null) out.push({ text: `رُصد ${n} منافسًا ضمن النطاق (${direct ?? 0} مباشر)، بكثافة ${v("competitor_density")} منشأة لكل كم².`, evidence: ["competitors_detected", "competitor_density"] });
  const wr = v("weighted_rating");
  if (wr != null) out.push({ text: `التقييم الموزون للمنافسين ${wr.toFixed(2)} من 5، والمتوسط البسيط ${v("avg_rating")?.toFixed(2) ?? "غير متوفر"}.`, evidence: ["weighted_rating", "avg_rating"] });
  const low = v("low_rated_share");
  if (low != null && low >= 30) out.push({ text: `${low.toFixed(0)}% من المنافسين ذوي 20 تقييمًا فأكثر تقييمهم دون 4.0 — قد يشير ذلك إلى تفاوت ملحوظ في الجودة يستحق التحقق.`, evidence: ["low_rated_share"] });
  const high = v("high_rated_count");
  if (high != null && high > 0) out.push({ text: `يوجد ${high} منافس مرتفع التقييم (≥4.5 و100+ تقييم) ذو حضور رقمي راسخ.`, evidence: ["high_rated_count"] });
  const ce = v("clustering_index");
  if (ce != null) out.push({ text: ce < 0.8 ? `المنافسون متجمعون جغرافيًا (مؤشر التجمع ${ce.toFixed(2)} أقل من 1).` : ce > 1.2 ? `المنافسون موزعون بانتظام نسبي (مؤشر التجمع ${ce.toFixed(2)}).` : `توزيع المنافسين قريب من العشوائي (مؤشر التجمع ${ce.toFixed(2)}).`, evidence: ["clustering_index"] });
  const nearest = v("nearest_competitor");
  if (nearest != null) out.push({ text: `أقرب منافس مباشر على بعد ${Math.round(nearest)} م بخط مستقيم.`, evidence: ["nearest_competitor"] });
  const inner = v("inner_concentration");
  if (inner != null && inner > 40) out.push({ text: `${inner.toFixed(0)}% من المنافسين داخل نصف القطر الداخلي (المتوقع 25% عند التوزيع المتساوي).`, evidence: ["inner_concentration"] });
  const tr = v("transit_count");
  if (tr != null) out.push({ text: tr ? `${tr} محطة نقل عام في النطاق، أقربها على ${Math.round(v("nearest_transit") ?? 0)} م.` : "لم تُرصد محطات نقل عام في النطاق لدى المصدر.", evidence: ["transit_count"] });
  return out;
}

/** خطوات تحقق عامة لا تعتمد على أرقام غير متوفرة */
export const VERIFICATION_STEPS = [
  "زيارة ميدانية في أوقات الذروة وخارجها لملاحظة الحركة الفعلية.",
  "جمع عروض إيجار فعلية لمواقع متاحة داخل النطاق.",
  "مراجعة البيانات الرسمية للسكان والإنفاق في الحي من الجهات المختصة.",
  "مقابلة عينة من العملاء المحتملين لاختبار التموضع المقترح.",
  "مقارنة الموقع مع موقعين بديلين على الأقل بنفس المنهجية.",
];

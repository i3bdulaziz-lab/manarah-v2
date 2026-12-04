// محرك التحليل الإحصائي الحتمي — يعمل بدون أي نموذج ذكاء اصطناعي.
// القاعدة: القيمة غير المتوفرة تبقى null وتُعرض «غير متوفر»، ولا تتحول إلى صفر.
import { FACILITY_LABELS, PRICE_LABELS, activityById } from "./activities";
import type { Dataset, Distribution, FacilityKind, Metric, PlaceRecord, StatsResult } from "./types";

export const HIGH_RATED = { minRating: 4.5, minCount: 100 };
export const LOW_RATED = { maxRating: 4.0, minCount: 20 };

export const SOURCE_LABEL: Record<Dataset["provider"], string> = {
  "google-server": "Google Places API (New) — من الخادم",
  "google-browser": "Google Places API (New) — من المتصفح",
  osm: "OpenStreetMap (Overpass API)",
};

const NA = "غير متوفر";
const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
const fmt = (n: number | null, digits = 1, unit = "") => (n == null ? NA : `${n.toFixed(digits)}${unit ? " " + unit : ""}`);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const isHighRated = (p: PlaceRecord) =>
  p.rating != null && p.ratingCount != null && p.rating >= HIGH_RATED.minRating && p.ratingCount >= HIGH_RATED.minCount;

/** المنشآت المطابقة للنشاط (النوع الأساسي ضمن فئات النشاط) — أساس العدد الرئيسي وكل المؤشرات */
export const competitorsOf = (d: Dataset) => d.records.filter((r) => r.role === "direct");
/** منشآت ذات صلة: ظهرت في طلب النشاط لكن نوعها الأساسي مختلف — تُعرض منفصلة ولا تُحتسب */
export const relatedOf = (d: Dataset) => d.records.filter((r) => r.role === "indirect");

/** هل نتائج النشاط محدودة بسقف المصدر؟ (Google: 20 نتيجة لكل طلب) */
export function resultLimit(d: Dataset) {
  const q = d.queries.filter((x) => x.purpose.startsWith("competitors"));
  return { capped: q.some((x) => x.capped), perRequest: q[0]?.limit ?? 20, requests: q.length };
}

/** متوسط مسافة أقرب جار بين المنافسين (متر) */
function meanNearestNeighbour(points: PlaceRecord[]): number | null {
  if (points.length < 2) return null;
  const R = 6371008.8;
  const toXY = (p: PlaceRecord) => {
    const lat = (p.location.lat * Math.PI) / 180;
    return { x: R * ((p.location.lng * Math.PI) / 180) * Math.cos(lat), y: R * lat };
  };
  const xy = points.map(toXY);
  let sum = 0;
  for (let i = 0; i < xy.length; i++) {
    let best = Infinity;
    for (let j = 0; j < xy.length; j++) {
      if (i === j) continue;
      const d = Math.hypot(xy[i].x - xy[j].x, xy[i].y - xy[j].y);
      if (d < best) best = d;
    }
    sum += best;
  }
  return sum / xy.length;
}

export function computeStats(d: Dataset): StatsResult {
  const src = SOURCE_LABEL[d.provider];
  const areaKm2 = Math.PI * (d.radiusM / 1000) ** 2;
  const act = activityById(d.activityId);
  const P = act.label;
  const S = act.singular;
  const C = competitorsOf(d);
  const related = relatedOf(d);
  const F = d.records.filter((r) => r.role === "facility");
  const T = d.records.filter((r) => r.role === "transit");
  const rated = C.filter((r) => r.rating != null && r.ratingCount != null && r.ratingCount > 0);
  const compQueries = d.queries.filter((q) => q.purpose.startsWith("competitors"));
  const capped = compQueries.some((q) => q.capped);
  const facQ = d.queries.filter((q) => q.purpose.startsWith("facilities"));
  const facOk = facQ.length > 0 && facQ.every((q) => q.status.state === "ok" || q.status.state === "empty");
  const trQ = d.queries.find((q) => q.purpose === "transit");
  const trOk = !!trQ && (trQ.status.state === "ok" || trQ.status.state === "empty");
  const capNote = capped
    ? `بلغ أحد طلبات ${P} الحد الأقصى للنتائج (${compQueries[0]?.limit ?? 20} لكل طلب)؛ العدد حد أدنى وقد توجد منشآت أخرى لم يُرجعها المصدر.`
    : "يعكس ما أرجعه المصدر فقط، وليس حصرًا رسميًا للمنشآت.";

  const metrics: Metric[] = [];
  const add = (m: Metric) => metrics.push(m);

  add({
    key: "competitors_detected",
    label: `${P} المرصودة`,
    value: C.length,
    unit: "منشأة",
    display: fmtInt(C.length),
    formula: "عدد المنشآت الفريدة التي يطابق نوعها الأساسي (primaryType) فئات النشاط داخل الدائرة، بعد إزالة التكرار بالمعرّف ثم بالاسم والموقع (≤ 30 م)",
    inputs: "نتائج طلبي «الأكثر شهرة» و«الأقرب» لفئات النشاط، وأي منشأة مطابقة ظهرت في الطلبات الأخرى",
    source: src,
    coverage: null,
    interpretation: `عدد ${P} التي رصدها المصدر فعليًا داخل نطاق الدراسة.`,
    limitation: capNote + (related.length ? ` لا يشمل ${related.length} منشأة ذات صلة نوعها الأساسي مختلف.` : ""),
  });
  add({
    key: "competitors_indirect",
    label: "منشآت ذات صلة (غير محتسبة)",
    value: related.length,
    unit: "منشأة",
    display: fmtInt(related.length),
    formula: "منشآت أرجعها طلب النشاط لكن نوعها الأساسي مختلف (مثل فندق يضم مطعمًا)",
    inputs: "types, primaryType",
    source: src,
    coverage: null,
    interpretation: "تُعرض للاطلاع فقط ولا تدخل في العدد الرئيسي ولا في المؤشرات.",
    limitation: "التصنيف يعتمد على تصنيف المصدر للمنشأة.",
  });
  const density = C.length / areaKm2;
  add({
    key: "competitor_density",
    label: `كثافة ${P}`,
    value: Math.round(density * 10) / 10,
    unit: "منشأة/كم²",
    display: `${density.toFixed(1)}`,
    formula: `عدد ${P} المرصودة ÷ مساحة دائرة الدراسة (π × نصف القطر²)`,
    inputs: `${C.length} منشأة، ${areaKm2.toFixed(2)} كم²`,
    source: `محسوب من ${src}`,
    coverage: null,
    interpretation: "مؤشر نسبي للمقارنة بين المواقع بنفس المنهجية.",
    limitation: "ليست دليلًا مؤكدًا على تشبع السوق. " + capNote,
  });

  const distances = C.map((r) => r.distanceM);
  const nearest = distances.length ? Math.min(...distances) : null;
  add({
    key: "nearest_competitor",
    label: `أقرب ${S}`,
    value: nearest,
    unit: "م",
    display: nearest == null ? NA : `${fmtInt(nearest)} م`,
    formula: `أقل مسافة مستقيمة (Haversine) بين مركز الدراسة و${P} المطابقة`,
    inputs: "إحداثيات المنشآت",
    source: `محسوب من ${src}`,
    coverage: null,
    interpretation: "كلما قلّت زادت المنافسة المباشرة على نفس العملاء القريبين.",
    limitation: "مسافة خط مستقيم، وليست مسافة طريق أو زمن وصول.",
  });
  const med = median(C.map((r) => r.distanceM));
  add({
    key: "median_distance",
    label: `وسيط مسافة ${P}`,
    value: med == null ? null : Math.round(med),
    unit: "م",
    display: med == null ? NA : `${fmtInt(med)} م`,
    formula: `وسيط المسافات المستقيمة بين مركز الدراسة و${P} المطابقة`,
    inputs: "إحداثيات المنشآت",
    source: `محسوب من ${src}`,
    coverage: null,
    interpretation: "يوضح هل المنافسون متركزون قرب الموقع أم على أطراف النطاق.",
    limitation: "مسافة خط مستقيم.",
  });

  const avg = rated.length ? rated.reduce((s, r) => s + r.rating!, 0) / rated.length : null;
  const sumN = rated.reduce((s, r) => s + r.ratingCount!, 0);
  const wavg = sumN ? rated.reduce((s, r) => s + r.rating! * r.ratingCount!, 0) / sumN : null;
  const ratingNA = !d.fields.rating ? "المصدر الحالي لا يوفّر التقييمات." : "";
  add({
    key: "avg_rating",
    label: `متوسط تقييم ${P}`,
    value: avg == null ? null : Math.round(avg * 100) / 100,
    unit: "من 5",
    display: fmt(avg, 2),
    formula: `المتوسط الحسابي لتقييمات ${P} التي لديها تقييم`,
    inputs: "rating",
    source: src,
    coverage: { available: rated.length, total: C.length },
    interpretation: "مستوى رضا العملاء المعلن لدى المنافسين.",
    limitation: ratingNA || "التقييم ليس مقياسًا للمبيعات أو حجم العملاء.",
  });
  add({
    key: "weighted_rating",
    label: "التقييم الموزون بعدد التقييمات",
    value: wavg == null ? null : Math.round(wavg * 100) / 100,
    unit: "من 5",
    display: fmt(wavg, 2),
    formula: "Σ(التقييم × عدد التقييمات) ÷ Σ(عدد التقييمات)",
    inputs: "rating, userRatingCount",
    source: src,
    coverage: { available: rated.length, total: C.length },
    interpretation: "يقلل أثر المنشآت ذات التقييمات القليلة.",
    limitation: ratingNA || "يتأثر بالمنشآت الأكثر شهرة.",
  });
  add({
    key: "rating_count_total",
    label: "إجمالي عدد التقييمات",
    value: rated.length ? sumN : null,
    unit: "تقييم",
    display: rated.length ? fmtInt(sumN) : NA,
    formula: `مجموع userRatingCount لـ${P} المطابقة`,
    inputs: "userRatingCount",
    source: src,
    coverage: { available: rated.length, total: C.length },
    interpretation: "مؤشر على نشاط التقييم الرقمي في النطاق.",
    limitation: (ratingNA || "") + " لا يمثل عدد العملاء أو الزيارات أو الإيرادات، وهو عدد تقييمات وليس مراجعات مكتوبة.",
  });
  const eligibleLow = rated.filter((r) => r.ratingCount! >= LOW_RATED.minCount);
  const lowShare = eligibleLow.length ? eligibleLow.filter((r) => r.rating! < LOW_RATED.maxRating).length / eligibleLow.length : null;
  add({
    key: "low_rated_share",
    label: `نسبة ${P} دون 4.0`,
    value: lowShare == null ? null : Math.round(lowShare * 1000) / 10,
    unit: "%",
    display: lowShare == null ? NA : `${(lowShare * 100).toFixed(0)}%`,
    formula: `عدد من تقييمهم < ${LOW_RATED.maxRating} ÷ عدد من لديهم ${LOW_RATED.minCount} تقييمًا فأكثر`,
    inputs: "rating, userRatingCount",
    source: src,
    coverage: { available: eligibleLow.length, total: C.length },
    interpretation: "ارتفاعها قد يشير إلى فجوة جودة ملحوظة لدى جزء من المنافسين.",
    limitation: ratingNA || `يستبعد من لديهم أقل من ${LOW_RATED.minCount} تقييمًا لتقليل التذبذب.`,
  });
  const highCount = d.fields.rating ? C.filter(isHighRated).length : null;
  add({
    key: "high_rated_count",
    label: `${P} مرتفعة التقييم`,
    value: highCount,
    unit: "منشأة",
    display: highCount == null ? NA : fmtInt(highCount),
    formula: `تقييم ≥ ${HIGH_RATED.minRating} مع ${HIGH_RATED.minCount} تقييم فأكثر`,
    inputs: "rating, userRatingCount",
    source: src,
    coverage: { available: rated.length, total: C.length },
    interpretation: "منشآت ذات سمعة رقمية راسخة يصعب منافستها بالجودة وحدها.",
    limitation: ratingNA || "معيار وصفي ثابت، ولا يعني قوة مالية أو حصة سوقية.",
  });

  // مؤشر التجمع (Clark–Evans): R = متوسط أقرب جار المرصود ÷ (0.5 / √كثافة)
  const mnn = C.length >= 5 ? meanNearestNeighbour(C) : null;
  const lambda = C.length / (Math.PI * d.radiusM ** 2);
  const ce = mnn != null && lambda > 0 ? mnn / (0.5 / Math.sqrt(lambda)) : null;
  add({
    key: "clustering_index",
    label: "مؤشر التجمع الجغرافي",
    value: ce == null ? null : Math.round(ce * 100) / 100,
    unit: "R",
    display: ce == null ? NA : ce.toFixed(2),
    formula: "Clark–Evans: R = متوسط مسافة أقرب جار ÷ (0.5 ÷ √(عدد المنشآت ÷ المساحة))",
    inputs: `إحداثيات ${P} (5 منشآت على الأقل)`,
    source: `محسوب من ${src}`,
    coverage: null,
    interpretation: "R < 1 تجمّع، R ≈ 1 توزيع عشوائي، R > 1 تشتت منتظم.",
    limitation: "لا يصحّح أثر الحواف، ويتأثر بحد نتائج المصدر.",
  });
  const inner = C.length ? C.filter((r) => r.distanceM <= d.radiusM / 2).length / C.length : null;
  add({
    key: "inner_concentration",
    label: "التركز في نصف القطر الداخلي",
    value: inner == null ? null : Math.round(inner * 1000) / 10,
    unit: "%",
    display: inner == null ? NA : `${(inner * 100).toFixed(0)}%`,
    formula: `نسبة ${P} ضمن نصف نصف القطر (المتوقع 25% عند التوزيع المتساوي)`,
    inputs: "المسافات",
    source: `محسوب من ${src}`,
    coverage: null,
    interpretation: "أعلى من 25% يعني تركز المنافسين قرب الموقع نفسه.",
    limitation: "طلب «الأقرب» يرفع تمثيل المنشآت القريبة عند بلوغ حد النتائج.",
  });

  add({
    key: "facilities_count",
    label: "المرافق المحيطة",
    value: facOk ? F.length : null,
    unit: "مرفق",
    display: facOk ? fmtInt(F.length) : NA,
    formula: "عدد المراكز التجارية والجامعات والمستشفيات والفنادق والمكاتب والمدارس والجوامع في النطاق",
    inputs: "طلبا المرافق",
    source: src,
    coverage: null,
    interpretation: "وجود مرافق جاذبة للحركة حول الموقع.",
    limitation: "لا يقيس حجم الحركة الفعلية أو عدد الزوار.",
  });
  const nearestTransit = T.length ? Math.min(...T.map((t) => t.distanceM)) : null;
  add({
    key: "transit_count",
    label: "محطات النقل العام",
    value: trOk ? T.length : null,
    unit: "محطة",
    display: trOk ? fmtInt(T.length) : NA,
    formula: "عدد محطات الحافلات والقطارات المرصودة في النطاق",
    inputs: "طلب النقل العام",
    source: src,
    coverage: null,
    interpretation: "مؤشر على سهولة الوصول بغير السيارة.",
    limitation: "لا يعكس تواتر الرحلات أو عدد الركاب.",
  });
  add({
    key: "nearest_transit",
    label: "أقرب محطة نقل عام",
    value: nearestTransit,
    unit: "م",
    display: nearestTransit == null ? NA : `${fmtInt(nearestTransit)} م`,
    formula: "أقل مسافة مستقيمة لمحطة نقل عام",
    inputs: "إحداثيات المحطات",
    source: `محسوب من ${src}`,
    coverage: null,
    interpretation: "قرب المحطة يسهل الوصول للعمالة والعملاء.",
    limitation: "مسافة خط مستقيم، وليست مسافة مشي فعلية.",
  });

  // التوزيعات
  const distributions: Distribution[] = [];
  const binsRating = [
    { label: "< 3.0", test: (r: number) => r < 3 },
    { label: "3.0–3.4", test: (r: number) => r >= 3 && r < 3.5 },
    { label: "3.5–3.9", test: (r: number) => r >= 3.5 && r < 4 },
    { label: "4.0–4.4", test: (r: number) => r >= 4 && r < 4.5 },
    { label: "4.5–5.0", test: (r: number) => r >= 4.5 },
  ];
  distributions.push({
    key: "rating",
    label: "توزيع التقييمات",
    unit: "منشأة",
    bins: binsRating.map((b) => ({ label: b.label, count: rated.filter((r) => b.test(r.rating!)).length })),
    total: C.length,
    missing: C.length - rated.length,
  });
  const binsCount = [
    { label: "1–19", lo: 1, hi: 19 },
    { label: "20–99", lo: 20, hi: 99 },
    { label: "100–499", lo: 100, hi: 499 },
    { label: "500–1999", lo: 500, hi: 1999 },
    { label: "2000+", lo: 2000, hi: Infinity },
  ];
  distributions.push({
    key: "rating_count",
    label: "توزيع عدد التقييمات",
    unit: "منشأة",
    bins: binsCount.map((b) => ({ label: b.label, count: rated.filter((r) => r.ratingCount! >= b.lo && r.ratingCount! <= b.hi).length })),
    total: C.length,
    missing: C.length - rated.length,
  });
  const priced = C.filter((r) => r.priceLevel != null);
  distributions.push({
    key: "price",
    label: "توزيع مستويات الأسعار",
    unit: "منشأة",
    bins: [1, 2, 3, 4].map((lv) => ({ label: PRICE_LABELS[lv], count: priced.filter((r) => r.priceLevel === lv).length })),
    total: C.length,
    missing: C.length - priced.length,
  });
  const ring = d.radiusM / 4;
  distributions.push({
    key: "distance",
    label: `توزيع ${P} حسب المسافة`,
    unit: "منشأة",
    bins: [0, 1, 2, 3].map((i) => ({
      label: `${fmtInt(i * ring)}–${fmtInt((i + 1) * ring)} م`,
      count: C.filter((r) => r.distanceM >= i * ring && (i === 3 ? r.distanceM <= d.radiusM : r.distanceM < (i + 1) * ring)).length,
    })),
    total: C.length,
    missing: 0,
  });
  const kinds = Object.keys(FACILITY_LABELS) as FacilityKind[];
  distributions.push({
    key: "facilities",
    label: "المرافق المحيطة حسب النوع",
    unit: "مرفق",
    bins: kinds.map((k) => ({ label: FACILITY_LABELS[k], count: F.filter((f) => f.facilityKind === k).length })).filter((b) => b.count > 0),
    total: F.length,
    missing: 0,
  });

  // اكتمال البيانات
  const items = [
    { label: "الإحداثيات", available: C.length, total: C.length },
    { label: "التقييم", available: d.fields.rating ? rated.length : 0, total: C.length },
    { label: "عدد التقييمات", available: d.fields.ratingCount ? rated.length : 0, total: C.length },
    { label: "مستوى السعر", available: priced.length, total: C.length },
    { label: "الاسم", available: C.filter((r) => r.name).length, total: C.length },
  ];
  const queriesOk = d.queries.filter((q) => q.status.state === "ok" || q.status.state === "empty").length / Math.max(1, d.queries.length);
  const fieldAvg = C.length ? items.reduce((s, i) => s + i.available / Math.max(1, i.total), 0) / items.length : 0;
  const score = Math.round((0.6 * fieldAvg + 0.4 * queriesOk) * 100);

  return { metrics, distributions, completeness: { score, items } };
}

export const metricByKey = (s: StatsResult, key: string) => s.metrics.find((m) => m.key === key) ?? null;

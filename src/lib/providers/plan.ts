// خطة الاستعلام الموحّدة لمزوّدي Google (الخادم والمتصفح).
// كل طلب Nearby Search يُرجع 20 نتيجة كحد أقصى؛ لذلك نوزّع الطلبات حسب الغرض.
import { FACILITY_GROUPS, TRANSIT, type Activity } from "../activities";
import { isInvalidTypeError, status } from "../status";
import type { QueryLog, QueryPurpose, ServiceStatus } from "../types";

export const GOOGLE_RESULT_LIMIT = 20;

/** شكل موحّد للسجل الخام قبل التطبيع (مستقل عن طريقة الجلب) */
export interface RawPlace {
  id: string;
  name: string | null;
  lat: number;
  lng: number;
  primaryType: string | null;
  types: string[];
  rating: number | null;
  ratingCount: number | null;
  priceLevel: number | null;
  businessStatus: string | null;
  mapsUri: string | null;
  address: string | null;
}

export type FetchResult = { ok: true; places: RawPlace[] } | { ok: false; status: ServiceStatus };
export type NearbyFetcher = (types: string[], rank: "POPULARITY" | "DISTANCE") => Promise<FetchResult>;

/**
 * أخطاء توقف كل الطلبات التالية فورًا (لا فائدة من الاستمرار، وكل طلب إضافي يستهلك الحصة أو يُرفض):
 * حد الاستخدام اليومي، تجاوز المعدل، مفتاح/صلاحيات/فوترة/خدمة غير مفعلة.
 */
export const STOP_STATES = new Set(["invalid_credentials", "unauthorized", "billing", "not_configured", "quota_exhausted", "rate_limited", "unsupported"]);

// إذا رفض المصدر الأنواع الإضافية مرة، نتذكر ذلك ولا نكرر طلبًا مرفوضًا (يوفّر طلبًا في كل تحليل لاحق)
const coreOnly = new Set<string>();

async function fetchTypes(core: string[], extra: string[], rank: "POPULARITY" | "DISTANCE", fetcher: NearbyFetcher) {
  const sig = core.join(",");
  if (!extra.length || coreOnly.has(sig)) return { res: await fetcher(core, rank), calls: 1 };
  const res = await fetcher([...core, ...extra], rank);
  if (!res.ok && isInvalidTypeError(res.status)) {
    coreOnly.add(sig);
    return { res: await fetcher(core, rank), calls: 2 };
  }
  return { res, calls: 1 };
}

const log = (purpose: QueryPurpose, st: ServiceStatus, returned = 0): QueryLog => ({
  purpose,
  status: st,
  returned,
  capped: returned >= GOOGLE_RESULT_LIMIT,
  limit: GOOGLE_RESULT_LIMIT,
});
const open = (places: RawPlace[]) => places.filter((p) => p.businessStatus !== "CLOSED_PERMANENTLY");

/**
 * الخطة المقتصدة (طلبان أو ثلاثة كحد أقصى، بالتتابع وليس بالتوازي):
 *  1) منشآت النشاط مرتبة حسب الشهرة.
 *  2) منشآت النشاط الأقرب — فقط إذا أعاد الطلب الأول الحد الأقصى (20)؛ وإلا فالطلب الأول أعاد كل ما لدى المصدر داخل الدائرة.
 *  3) المحيط: المرافق ومحطات النقل في طلب واحد مشترك.
 * أي خطأ من STOP_STATES يوقف الطلبات التالية فورًا.
 */
export async function executePlan(activity: Activity, fetcher: NearbyFetcher) {
  const queries: QueryLog[] = [];
  const results: { purpose: QueryPurpose; places: RawPlace[] }[] = [];
  let calls = 0;

  // 1) الأكثر شهرة
  const q1 = await fetchTypes(activity.coreTypes, activity.extraTypes, "POPULARITY", fetcher);
  calls += q1.calls;
  if (!q1.res.ok) {
    queries.push(log("competitors_popular", q1.res.status));
    return { ok: false as const, status: q1.res.status, queries, results, calls };
  }
  queries.push(log("competitors_popular", status(q1.res.places.length ? "ok" : "empty"), q1.res.places.length));
  results.push({ purpose: "competitors_popular", places: open(q1.res.places) });

  let stopped: ServiceStatus | null = null;

  // 2) الأقرب — فقط عند بلوغ الحد
  if (q1.res.places.length >= GOOGLE_RESULT_LIMIT) {
    const q2 = await fetchTypes(activity.coreTypes, activity.extraTypes, "DISTANCE", fetcher);
    calls += q2.calls;
    if (q2.res.ok) {
      queries.push(log("competitors_nearest", status(q2.res.places.length ? "ok" : "empty"), q2.res.places.length));
      results.push({ purpose: "competitors_nearest", places: open(q2.res.places) });
    } else {
      queries.push(log("competitors_nearest", q2.res.status));
      if (STOP_STATES.has(q2.res.status.state)) stopped = q2.res.status;
    }
  }

  // 3) المحيط (مرافق + نقل) في طلب واحد
  if (stopped) {
    const skipped = status(stopped.state, { ...stopped, code: `${stopped.code ?? stopped.state} — لم يُرسل الطلب`, detail: "أُوقف بعد بلوغ الحد في طلب سابق" });
    queries.push(log("facilities_a", skipped), log("transit", skipped));
  } else {
    const core = [...FACILITY_GROUPS.flatMap((g) => g.coreTypes), ...TRANSIT.coreTypes];
    const extra = [...FACILITY_GROUPS.flatMap((g) => g.extraTypes), ...TRANSIT.extraTypes];
    const q3 = await fetchTypes(core, extra, "POPULARITY", fetcher);
    calls += q3.calls;
    if (q3.res.ok) {
      const transitTypes = new Set([...TRANSIT.coreTypes, ...TRANSIT.extraTypes]);
      const isTransit = (p: RawPlace) => (p.primaryType ? transitTypes.has(p.primaryType) : p.types.some((t) => transitTypes.has(t)));
      const all = open(q3.res.places);
      const tr = all.filter(isTransit);
      const fac = all.filter((p) => !isTransit(p));
      const capped = q3.res.places.length >= GOOGLE_RESULT_LIMIT;
      // الطلب مشترك: عند بلوغ الحد يُعلَّم الغرضان معًا بأنهما محدودان
      queries.push(
        { ...log("facilities_a", status(fac.length ? "ok" : "empty"), fac.length), capped },
        { ...log("transit", status(tr.length ? "ok" : "empty"), tr.length), capped }
      );
      results.push({ purpose: "facilities_a", places: fac }, { purpose: "transit", places: tr });
    } else {
      queries.push(log("facilities_a", q3.res.status), log("transit", q3.res.status));
    }
  }
  return { ok: true as const, queries, results, calls };
}

export type PlanResult = Awaited<ReturnType<typeof executePlan>>;

const PRICE: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
  FREE: 0,
  INEXPENSIVE: 1,
  MODERATE: 2,
  EXPENSIVE: 3,
  VERY_EXPENSIVE: 4,
};
export const priceToNumber = (p: unknown): number | null => (typeof p === "string" && p in PRICE ? PRICE[p] : null);
export const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

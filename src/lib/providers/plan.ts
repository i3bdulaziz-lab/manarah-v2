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

interface PlannedQuery {
  purpose: QueryPurpose;
  core: string[];
  extra: string[];
  rank: "POPULARITY" | "DISTANCE";
}

export function buildPlan(activity: Activity): PlannedQuery[] {
  return [
    { purpose: "competitors_popular", core: activity.coreTypes, extra: activity.extraTypes, rank: "POPULARITY" },
    { purpose: "competitors_nearest", core: activity.coreTypes, extra: activity.extraTypes, rank: "DISTANCE" },
    ...FACILITY_GROUPS.map((g) => ({ purpose: g.purpose, core: g.coreTypes, extra: g.extraTypes, rank: "POPULARITY" as const })),
    { purpose: "transit", core: TRANSIT.coreTypes, extra: TRANSIT.extraTypes, rank: "DISTANCE" },
  ];
}

async function runOne(q: PlannedQuery, fetcher: NearbyFetcher): Promise<{ log: QueryLog; places: RawPlace[] }> {
  let res = await fetcher([...q.core, ...q.extra], q.rank);
  // إذا رفض المصدر أحد الأنواع الإضافية نعيد الطلب بالأنواع الأساسية فقط
  if (!res.ok && q.extra.length && isInvalidTypeError(res.status)) res = await fetcher(q.core, q.rank);
  if (!res.ok) return { log: { purpose: q.purpose, status: res.status, returned: 0, capped: false, limit: GOOGLE_RESULT_LIMIT }, places: [] };
  const places = res.places.filter((p) => p.businessStatus !== "CLOSED_PERMANENTLY");
  return {
    log: {
      purpose: q.purpose,
      status: status(res.places.length ? "ok" : "empty"),
      returned: res.places.length,
      capped: res.places.length >= GOOGLE_RESULT_LIMIT,
      limit: GOOGLE_RESULT_LIMIT,
    },
    places,
  };
}

const FATAL = new Set(["invalid_credentials", "unauthorized", "billing", "not_configured", "quota_exhausted", "unsupported"]);

/**
 * ينفّذ الخطة: يبدأ بطلب المنافسين الأساسي؛ إن فشل بخطأ صلاحيات/إعداد يتوقف فورًا
 * (لا نستهلك الحصة بطلبات محكومة بالفشل)، وإلا ينفّذ بقية الطلبات بالتوازي.
 */
export async function executePlan(activity: Activity, fetcher: NearbyFetcher) {
  const plan = buildPlan(activity);
  const first = await runOne(plan[0], fetcher);
  if (first.log.status.state !== "ok" && first.log.status.state !== "empty") {
    const fatal = FATAL.has(first.log.status.state);
    if (fatal) return { ok: false as const, status: first.log.status, queries: [first.log], results: [] };
  }
  const rest = await Promise.all(plan.slice(1).map((q) => runOne(q, fetcher)));
  const all = [first, ...rest];
  const competitorsOk = all.slice(0, 2).some((r) => r.log.status.state === "ok" || r.log.status.state === "empty");
  if (!competitorsOk) return { ok: false as const, status: first.log.status, queries: all.map((r) => r.log), results: [] };
  return {
    ok: true as const,
    queries: all.map((r) => r.log),
    results: all.map((r) => ({ purpose: r.log.purpose, places: r.places })),
  };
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

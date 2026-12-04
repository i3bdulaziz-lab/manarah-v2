"use client";
// OpenStreetMap عبر Overpass من متصفح المستخدم مباشرة (المسار الأول لـ OSM).
// السبب: بعض خوادم Overpass العامة تحجب عناوين الخوادم السحابية (Vercel/AWS) بـ HTTP 406،
// بينما تقبل طلبات المتصفحات العادية (كما يفعل overpass-turbo). لا يحتاج مفتاحًا ولا أسرارًا.
// الطلب POST بنموذج form-urlencoded = «طلب بسيط» لا يستدعي preflight.
import type { Activity } from "../activities";
import type { LatLng, PlaceRecord, QueryLog } from "../types";
import { fromOsm } from "./normalize";
import { DEFAULT_OVERPASS, osmQueries, runOverpass, type OverpassAttempt } from "./overpassCore";
import type { ServiceStatus } from "../types";

export type OsmBrowserResult =
  | { ok: true; records: PlaceRecord[]; queries: QueryLog[]; server: string; attempts: OverpassAttempt[] }
  | { ok: false; status: ServiceStatus; attempts: OverpassAttempt[] };

export async function fetchOsmBrowser(activity: Activity, center: LatLng, radiusM: number): Promise<OsmBrowserResult> {
  const res = await runOverpass({ servers: DEFAULT_OVERPASS, via: "browser" }, activity, center, radiusM);
  if (!res.ok) return res;
  const records = fromOsm(res.elements, activity, center, radiusM);
  return { ok: true, records, queries: osmQueries(records), server: res.cached ? `${res.server} (نسخة محفوظة مؤقتًا)` : res.server, attempts: res.attempts };
}

import "server-only";
// OpenStreetMap عبر Overpass API — مصدر بديل مجاني بدون مفتاح.
// الترخيص: ODbL — يجب إظهار «© OpenStreetMap contributors».
// لا يحتوي OSM على تقييمات أو أعداد تقييمات أو مستويات أسعار ⇒ تبقى null.
import { FACILITY_GROUPS, TRANSIT, type Activity } from "../activities";
import { classifyFetchError, classifyGoogleError, status } from "../status";
import type { LatLng, ServiceStatus } from "../types";
import type { OsmElement } from "./osm-types";
export type { OsmElement };

export const OVERPASS_URL = () => process.env["OVERPASS_URL"]?.trim() || "https://overpass-api.de/api/interpreter";
const UA = "MANARAH/2.0 (spatial market analysis; low-volume, on-demand)";

/** "amenity=cafe|restaurant" ⇒ [amenity~"^(cafe|restaurant)$"] */
const selector = (spec: string) => {
  const [k, v] = spec.split("=");
  return `["${k}"~"^(${v})$"]`;
};

export const OSM_LIMITS = { competitors: 250, facilities: 150, transit: 100 };

/** ثلاث مجموعات مستقلة بحدود منفصلة حتى لا تُقصي المرافق نتائجَ المنافسين */
export function buildQuery(activity: Activity, c: LatLng, r: number) {
  const around = `(around:${Math.round(r)},${c.lat.toFixed(6)},${c.lng.toFixed(6)})`;
  const set = (specs: string[], name: string) => `(${specs.map((s) => `nwr${selector(s)}${around};`).join("")})->.${name};`;
  return (
    `[out:json][timeout:20];` +
    set(activity.osm, "c") +
    set(FACILITY_GROUPS.flatMap((g) => g.osm), "f") +
    set(TRANSIT.osm, "t") +
    `.c out center tags ${OSM_LIMITS.competitors};.f out center tags ${OSM_LIMITS.facilities};.t out center tags ${OSM_LIMITS.transit};`
  );
}

export async function fetchOsm(activity: Activity, center: LatLng, radiusM: number): Promise<{ ok: true; elements: OsmElement[] } | { ok: false; status: ServiceStatus }> {
  try {
    const res = await fetch(OVERPASS_URL(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA, Accept: "application/json" },
      body: new URLSearchParams({ data: buildQuery(activity, center, radiusM) }),
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    const text = await res.text();
    if (!res.ok) {
      // Overpass: 429 = تجاوز المعدل، 504 = ازدحام الخادم
      return { ok: false, status: classifyGoogleError(res.status, text, res.headers.get("retry-after")) };
    }
    const json = JSON.parse(text) as { elements?: OsmElement[]; remark?: string };
    if (json.remark && /runtime error|timed out/i.test(json.remark)) return { ok: false, status: status("timeout", { code: "OVERPASS_REMARK" }) };
    return { ok: true, elements: json.elements ?? [] };
  } catch (e) {
    return { ok: false, status: classifyFetchError(e) };
  }
}

export async function probeOverpass(): Promise<ServiceStatus> {
  try {
    const url = OVERPASS_URL().replace(/interpreter$/, "status");
    const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) return classifyGoogleError(res.status, "");
    return status("ok");
  } catch (e) {
    return classifyFetchError(e);
  }
}

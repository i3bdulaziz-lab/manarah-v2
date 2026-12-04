import "server-only";
// OpenStreetMap عبر Overpass API من الخادم — يُستخدم احتياطًا بعد محاولة المتصفح،
// لأن بعض خوادم Overpass تحجب عناوين الخوادم السحابية (HTTP 406).
import type { Activity } from "../activities";
import { classifyFetchError, status } from "../status";
import type { LatLng, ServiceStatus } from "../types";
import { DEFAULT_OVERPASS, hostOf, runOverpass, type OsmFetch } from "./overpassCore";
export type { OsmElement } from "./osm-types";
export { DEFAULT_OVERPASS, OSM_LIMITS, buildQuery, classifyOverpass, hostOf, type OsmFetch, type OverpassAttempt } from "./overpassCore";

/** يمكن استبدال القائمة بـ OVERPASS_URLS (مفصولة بفواصل، https فقط، حتى 5) — مثلًا خادم Overpass خاص. */
export function overpassServers(): string[] {
  const list = (process.env["OVERPASS_URLS"] ?? "").split(",").map((x) => x.trim()).filter((x) => /^https:\/\//.test(x));
  if (list.length) return list.slice(0, 5);
  const single = process.env["OVERPASS_URL"]?.trim();
  return single ? [single] : DEFAULT_OVERPASS;
}
/** للتوافق مع الاستخدامات القديمة */
export const OVERPASS_URL = () => overpassServers()[0];

const UA = "MANARAH/2.2 (spatial market analysis; low-volume, on-demand; +https://spatial-intelligence-iota.vercel.app)";

export function fetchOsm(activity: Activity, center: LatLng, radiusM: number): Promise<OsmFetch> {
  return runOverpass({ servers: overpassServers(), headers: { "User-Agent": UA }, via: "server" }, activity, center, radiusM);
}

export async function probeOverpass(): Promise<ServiceStatus> {
  // فحص خفيف لكل خادم عبر /api/status (لا يستهلك خانة استعلام)
  const results = await Promise.all(
    overpassServers().map(async (u) => {
      const host = hostOf(u);
      try {
        const res = await fetch(u.replace(/interpreter$/, "status"), { headers: { "User-Agent": UA }, cache: "no-store", signal: AbortSignal.timeout(6000) });
        const text = await res.text();
        if (!res.ok) return { host, ok: false, code: `HTTP ${res.status}` };
        const slots = text.match(/(\d+) slots? available now/i)?.[1];
        return { host, ok: true, code: slots != null ? `${slots} خانات متاحة` : "HTTP 200" };
      } catch (e) {
        return { host, ok: false, code: classifyFetchError(e).code ?? "network" };
      }
    })
  );
  const anyOk = results.some((r) => r.ok);
  return status(anyOk ? (results.every((r) => r.ok) ? "ok" : "partial") : "outage", { code: "Overpass", detail: results.map((r) => `${r.host}: ${r.code}`).join(" · ") });
}

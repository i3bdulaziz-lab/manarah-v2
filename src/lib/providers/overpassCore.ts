// نواة Overpass المشتركة بين المتصفح والخادم (لا تحتوي أسرارًا — OSM لا يحتاج مفتاحًا).
// الترخيص: ODbL — يجب إظهار «© OpenStreetMap contributors».
import { FACILITY_GROUPS, TRANSIT, type Activity } from "../activities";
import { classifyFetchError, sanitize, status } from "../status";
import type { LatLng, PlaceRecord, QueryLog, ServiceStatus } from "../types";
import type { OsmElement } from "./osm-types";

/**
 * خوادم Overpass العامة بالترتيب. التبديل يتم بالتتابع (لا طلبات متوازية) وفقط عند خطأ عابر
 * (ازدحام/تجاوز معدل/مهلة/شبكة)، مع احترام Retry-After وفترة تهدئة لكل خادم.
 * - overpass-api.de: الخادم الرئيسي (FOSSGIS). السياسة: استخدام معتدل (< 10,000 طلب/يوم).
 * - overpass.private.coffee: خادم عام من Private.coffee؛ يطلب تحسين الاستعلامات وتقليل الطلبات المتزامنة.
 * - maps.mail.ru: خادم VK Maps العام المدرج في ويكي OSM.
 * يمكن استبدال القائمة بـ OVERPASS_URLS (مفصولة بفواصل) — مثلًا خادم Overpass خاص.
 */
export const DEFAULT_OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

export const hostOf = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return "overpass";
  }
};

const ATTEMPT_TIMEOUT_MS = 15_000;
const TOTAL_BUDGET_MS = 45_000;

/** "amenity=cafe|restaurant" ⇒ [amenity~"^(cafe|restaurant)$"] */
const selector = (spec: string) => {
  const [k, v] = spec.split("=");
  return `["${k}"~"^(${v})$"]`;
};

export const OSM_LIMITS = { competitors: 250, facilities: 150, transit: 100 };

/** ثلاث مجموعات مستقلة بحدود منفصلة حتى لا تُقصي المرافق نتائجَ النشاط. مهلة الخادم أقل من مهلة العميل. */
export function buildQuery(activity: Activity, c: LatLng, r: number) {
  const around = `(around:${Math.round(r)},${c.lat.toFixed(6)},${c.lng.toFixed(6)})`;
  const set = (specs: string[], name: string) => `(${specs.map((s) => `nwr${selector(s)}${around};`).join("")})->.${name};`;
  return (
    `[out:json][timeout:12][maxsize:33554432];` +
    set(activity.osm, "c") +
    set(FACILITY_GROUPS.flatMap((g) => g.osm), "f") +
    set(TRANSIT.osm, "t") +
    `.c out center tags ${OSM_LIMITS.competitors};.f out center tags ${OSM_LIMITS.facilities};.t out center tags ${OSM_LIMITS.transit};`
  );
}

/** تصنيف دقيق لاستجابات Overpass (لا تُعامل كأخطاء Google) */
export function classifyOverpass(httpStatus: number, body: string, retryAfter: string | null): ServiceStatus {
  const ra = retryAfter ? parseFloat(retryAfter) : undefined;
  const retryAfterSec = Number.isFinite(ra) ? ra : undefined;
  const reason = sanitize(body.replace(/<[^>]+>/g, " ").match(/(rate_limited|Dispatcher_Client|runtime error[^.]*|Timeout[^.]*|out of memory[^.]*|Error:[^.]*)/i)?.[0] ?? "", 140);
  const map: Record<number, [ServiceStatus["state"], string]> = {
    400: ["unknown", "HTTP 400 Bad Request — الاستعلام مرفوض من الخادم"],
    403: ["unauthorized", "HTTP 403 Forbidden — الخادم يرفض هذا العميل"],
    406: ["unauthorized", "HTTP 406 Not Acceptable — الخادم يحجب هذا العميل (غالبًا عناوين الخوادم السحابية مثل Vercel/AWS أو ترويسة User-Agent)"],
    429: ["rate_limited", "HTTP 429 Too Many Requests — تجاوز عدد الطلبات المسموح للخادم"],
    502: ["outage", "HTTP 502 Bad Gateway — الخادم غير متاح"],
    503: ["outage", "HTTP 503 Service Unavailable — الخادم متوقف أو مشغول"],
    504: ["outage", "HTTP 504 Gateway Timeout — الخادم مزدحم ولم يُكمل الاستعلام"],
  };
  const [state, code] = map[httpStatus] ?? [httpStatus >= 500 ? "outage" : "unknown", `HTTP ${httpStatus}`];
  return status(state, { code, detail: reason || undefined, retryAfterSec });
}

/** HTTP 200 لكن المحتوى ليس JSON: غالبًا صفحة HTML (تحقق من البوتات/صفحة خطأ/صيانة) — نعرض عنوانها */
export function nonJson(text: string): ServiceStatus {
  const title = text.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim();
  const isHtml = /<html|<!doctype html/i.test(text);
  const bot = /anubis|not a bot|captcha|challenge|cloudflare/i.test(text);
  return status("outage", {
    code: `HTTP 200 — استجابة ليست JSON${isHtml ? " (صفحة HTML" + (bot ? ": تحقق من البرامج الآلية" : "") + ")" : ""}`,
    detail: sanitize(title ? `عنوان الصفحة: ${title}` : text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), 140) || undefined,
  });
}

/* ------------------------- تهدئة لكل خادم + ذاكرة مؤقتة ------------------------- */
const cooldown = new Map<string, { until: number; status: ServiceStatus }>();
const cache = new Map<string, { at: number; elements: OsmElement[]; server: string }>();
const CACHE_MS = 10 * 60_000; // بيانات OSM (ODbL) يجوز تخزينها؛ نكتفي بعشر دقائق لتقليل الضغط على الخوادم العامة

function coolDown(url: string, st: ServiceStatus) {
  const sec = st.state === "rate_limited" ? Math.min(Math.max(st.retryAfterSec ?? 60, 30), 600) : st.state === "outage" || st.state === "timeout" ? 30 : 0;
  if (sec) cooldown.set(url, { until: Date.now() + sec * 1000, status: st });
}

export interface OverpassAttempt {
  server: string;
  state: ServiceStatus["state"];
  code: string;
  detail?: string;
  ms?: number;
}

export type OsmFetch =
  | { ok: true; elements: OsmElement[]; server: string; cached: boolean; attempts: OverpassAttempt[] }
  | { ok: false; status: ServiceStatus; attempts: OverpassAttempt[] };

export interface OverpassClient {
  servers: string[];
  /** ترويسات إضافية (الخادم يرسل User-Agent معرِّفًا؛ المتصفح يرسل ترويساته تلقائيًا) */
  headers?: Record<string, string>;
  /** وصف القناة في رسائل الخطأ */
  via: "browser" | "server";
}

export async function runOverpass(client: OverpassClient, activity: Activity, center: LatLng, radiusM: number): Promise<OsmFetch> {
  const query = buildQuery(activity, center, radiusM);
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ok: true, elements: hit.elements, server: hit.server, cached: true, attempts: [] };

  const started = Date.now();
  const attempts: OverpassAttempt[] = [];
  let last: ServiceStatus | null = null;

  for (const url of client.servers) {
    const host = hostOf(url);
    const cd = cooldown.get(url);
    if (cd && cd.until > Date.now()) {
      attempts.push({ server: host, state: cd.status.state, code: `تم التخطي — في فترة تهدئة ${Math.ceil((cd.until - Date.now()) / 1000)}ث بعد ${cd.status.code ?? cd.status.state}` });
      last = cd.status;
      continue;
    }
    const remaining = TOTAL_BUDGET_MS - (Date.now() - started);
    if (remaining < 4000) break;
    const t0 = Date.now();
    let st: ServiceStatus;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", ...client.headers },
        body: new URLSearchParams({ data: query }),
        cache: "no-store",
        signal: AbortSignal.timeout(Math.min(ATTEMPT_TIMEOUT_MS, remaining)),
      });
      const text = await res.text();
      if (res.ok) {
        try {
          const json = JSON.parse(text) as { elements?: OsmElement[]; remark?: string };
          if (json.remark && /runtime error|timed out|out of memory/i.test(json.remark)) {
            st = status("timeout", { code: "Overpass remark — الخادم أوقف الاستعلام", detail: sanitize(json.remark, 140) });
          } else {
            const elements = json.elements ?? [];
            cache.set(query, { at: Date.now(), elements, server: host });
            if (cache.size > 40) cache.delete(cache.keys().next().value!);
            attempts.push({ server: host, state: "ok", code: `HTTP 200`, ms: Date.now() - t0 });
            return { ok: true, elements, server: host, cached: false, attempts };
          }
        } catch {
          st = nonJson(text);
        }
      } else st = classifyOverpass(res.status, text, res.headers.get("retry-after"));
    } catch (e) {
      const base = classifyFetchError(e);
      st =
        base.state === "timeout"
          ? status("timeout", { code: `لا استجابة خلال ${Math.round((Date.now() - t0) / 1000)}ث (${base.code})` })
          : base.state === "network" && client.via === "browser"
            ? status("network", { code: `${base.code} — تعذّر الاتصال من المتصفح`, detail: "رفض الخادم الطلب عبر المتصفح (CORS) أو حجبته الشبكة/إضافة في المتصفح." })
            : base;
    }
    attempts.push({ server: host, state: st.state, code: st.code ?? st.state, detail: st.detail, ms: Date.now() - t0 });
    last = st;
    coolDown(url, st);
    // أخطاء غير عابرة (استعلام مرفوض/حظر) لا تُصلحها خوادم أخرى غالبًا — لكن 403 قد يكون خاصًا بخادم، فنكمل
    if (st.state === "unknown" && st.code?.startsWith("HTTP 400")) break;
  }

  const summary = attempts.map((a) => `${a.server}: ${a.code}`).join(" · ");
  return {
    ok: false,
    status: status(last?.state ?? "outage", {
      code: attempts.length > 1 ? `فشلت كل خوادم Overpass (${attempts.length}) — ${client.via === "browser" ? "من المتصفح" : "من الخادم"}` : last?.code ?? "OVERPASS",
      detail: summary.slice(0, 400),
      retryAfterSec: last?.retryAfterSec,
    }),
    attempts,
  };
}

/** سجل الطلبات المعروض في التقرير لنتيجة Overpass */
export function osmQueries(records: PlaceRecord[]): QueryLog[] {
  const count = (role: string) => records.filter((r) => r.role === role || (role === "competitor" && r.role === "direct")).length;
  const mk = (purpose: QueryLog["purpose"], n: number, limit: number): QueryLog => ({ purpose, status: status(n ? "ok" : "empty"), returned: n, capped: n >= limit, limit });
  return [mk("competitors_popular", count("competitor"), OSM_LIMITS.competitors), mk("facilities_a", count("facility"), OSM_LIMITS.facilities), mk("transit", count("transit"), OSM_LIMITS.transit)];
}

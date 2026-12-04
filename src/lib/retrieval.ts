"use client";
// منسّق جلب البيانات: Google (خادم) ← Google (متصفح) ← OpenStreetMap (المتصفح ثم الخادم).
// يتنقل للمصدر التالي فقط عند فشل فعلي، ويسجّل سبب كل فشل.
import { activityById } from "./activities";
import { setService } from "./connection";
import { browserNearbyFetcher, browserPlacesAvailable } from "./providers/googleBrowser";
import { GOOGLE_FIELDS, OSM_FIELDS, fromGoogle } from "./providers/normalize";
import { googleBlock, noteGoogleFailure, skippedStatus, type GoogleChannel } from "./providers/googleGuard";
import { fetchOsmBrowser } from "./providers/osmBrowser";
import { STOP_STATES, executePlan, type PlanResult } from "./providers/plan";
import { classifyFetchError, status } from "./status";
import { computeStats } from "./stats";
import { computeSuitability } from "./suitability";
import type { Analysis, Dataset, PlaceRecord, ProviderId, QueryLog, ServiceStatus, Study } from "./types";

export type ProviderPref = "auto" | "google" | "osm";

interface Opts {
  pref: ProviderPref;
  serverGoogle: boolean;
  signal?: AbortSignal;
  onStep?: (text: string) => void;
}

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T | { ok: false; status: ServiceStatus }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    const json = (await res.json().catch(() => null)) as T | null;
    if (!json) return { ok: false, status: status(res.status >= 500 ? "outage" : "unknown", { code: `HTTP ${res.status}` }) };
    return json;
  } catch (e) {
    return { ok: false, status: classifyFetchError(e) };
  }
}

function planStatus(p: PlanResult): ServiceStatus {
  if (!p.ok) return p.status;
  const bad = p.queries.filter((q) => q.status.state !== "ok" && q.status.state !== "empty").length;
  const total = p.queries.reduce((s, q) => s + q.returned, 0);
  return status(bad ? "partial" : total ? "ok" : "empty");
}

export async function retrieve(study: Pick<Study, "center" | "radiusM" | "activityId">, opts: Opts) {
  const activity = activityById(study.activityId);
  const failed: { provider: ProviderId; status: ServiceStatus }[] = [];
  const base = { center: study.center, radiusM: study.radiusM, activityId: study.activityId };
  const make = (provider: ProviderId, records: PlaceRecord[], queries: QueryLog[]): Dataset => ({
    provider,
    retrievedAt: new Date().toISOString(),
    ...base,
    records,
    queries,
    fields: provider === "osm" ? OSM_FIELDS : GOOGLE_FIELDS,
    failedProviders: failed,
  });

  if (opts.pref !== "osm") {
    if (opts.serverGoogle) {
      const blocked = googleBlock("google-server");
      if (blocked) failed.push({ provider: "google-server", status: skippedStatus(blocked) });
      else {
        opts.onStep?.("جارٍ جلب البيانات من Google Places");
        setService("places", "loading");
        const r = await postJson<PlanResult>("/api/places", base, opts.signal);
        if (r.ok) {
          setService("places", planStatus(r as PlanResult), { provider: "Google Places API (New) — الخادم" });
          const p = r as Extract<PlanResult, { ok: true }>;
          noteStop("google-server", p.queries);
          return make("google-server", fromGoogle(p.results, activity, study.center, study.radiusM, "google-server"), p.queries);
        }
        failed.push({ provider: "google-server", status: r.status });
        noteGoogleFailure("google-server", r.status);
        setService("places", r.status, { provider: "Google Places API (New) — الخادم" });
      }
    }
    const blocked = googleBlock("google-browser");
    if (blocked) {
      const st = skippedStatus(blocked);
      failed.push({ provider: "google-browser", status: st });
      setService("places", st, { provider: "Google Places API (New) — المتصفح" });
    } else if (browserPlacesAvailable()) {
      opts.onStep?.("جارٍ جلب البيانات من Google Places عبر المتصفح");
      setService("places", "loading");
      const p = await executePlan(activity, browserNearbyFetcher(study.center, study.radiusM));
      if (p.ok) {
        setService("places", planStatus(p), { provider: "Google Places API (New) — المتصفح" });
        noteStop("google-browser", p.queries);
        return make("google-browser", fromGoogle(p.results, activity, study.center, study.radiusM, "google-browser"), p.queries);
      }
      failed.push({ provider: "google-browser", status: p.status });
      noteGoogleFailure("google-browser", p.status);
      setService("places", p.status, { provider: "Google Places API (New) — المتصفح" });
    } else if (!opts.serverGoogle) {
      const st = status("not_configured", { code: "MAPS_NOT_LOADED", detail: "مكتبة خرائط Google لم تُحمَّل في المتصفح (لا يوجد مفتاح أو فشل التحميل)." });
      failed.push({ provider: "google-browser", status: st });
      setService("places", st);
    }
  }

  if (opts.pref !== "google") {
    opts.onStep?.("جارٍ جلب البيانات من OpenStreetMap");
    setService("osm", "loading");
    // 1) من المتصفح مباشرة: عنوان IP المستخدم لا تحجبه خوادم Overpass (بخلاف عناوين Vercel/AWS)
    const b = await fetchOsmBrowser(activity, study.center, study.radiusM);
    if (b.ok) {
      setService("osm", status(b.records.length ? "ok" : "empty", { code: `${b.server} — من المتصفح` }), { provider: `OpenStreetMap (Overpass — ${b.server}، من المتصفح)` });
      return make("osm", b.records, b.queries);
    }
    // 2) احتياطًا من الخادم (قد ينجح مع خادم مخصص عبر OVERPASS_URLS)
    opts.onStep?.("جارٍ المحاولة عبر خادم منارة");
    const r = await postJson<{ ok: true; records: PlaceRecord[]; queries: QueryLog[]; server?: string }>("/api/osm", base, opts.signal);
    if (r.ok) {
      const rr = r as { ok: true; records: PlaceRecord[]; queries: QueryLog[]; server?: string };
      setService("osm", status(rr.records.length ? "ok" : "empty", { code: rr.server }), { provider: `OpenStreetMap (Overpass${rr.server ? ` — ${rr.server}` : ""}، من الخادم)` });
      return make("osm", rr.records, rr.queries);
    }
    const st = status(r.status.state, {
      code: `فشل OpenStreetMap من المتصفح ومن الخادم`,
      detail: `المتصفح — ${b.status.detail ?? b.status.code ?? b.status.state} ‖ الخادم — ${r.status.detail ?? r.status.code ?? r.status.state}`.slice(0, 700),
      retryAfterSec: r.status.retryAfterSec ?? b.status.retryAfterSec,
    });
    failed.push({ provider: "osm", status: st });
    setService("osm", st);
  }
  return { failed };
}

/** إن توقفت الخطة جزئيًا بسبب حد الاستخدام، نوقف Google للتحليلات التالية أيضًا */
function noteStop(c: GoogleChannel, queries: QueryLog[]) {
  const hit = queries.find((q) => STOP_STATES.has(q.status.state));
  if (hit) noteGoogleFailure(c, hit.status);
}

export function buildAnalysis(study: Study, dataset: Dataset): Analysis {
  const stats = computeStats(dataset);
  const suitability = computeSuitability(dataset, stats);
  const createdAt = new Date().toISOString();
  return {
    id: `${dataset.provider}:${study.activityId}:${study.center.lat.toFixed(5)},${study.center.lng.toFixed(5)}:${study.radiusM}:${createdAt}`,
    study,
    dataset,
    stats,
    suitability,
    createdAt,
  };
}

"use client";

import { useState } from "react";
import { ArrowLeft, Crosshair, Loader2, MapPin, Plus, Check, Search } from "lucide-react";
import { ACTIVITIES, activityById } from "@/lib/activities";
import { CITIES } from "@/lib/cities";
import { setService } from "@/lib/connection";
import { fmtCoord, parseCoordinates } from "@/lib/geo";
import { browserPlacesAvailable, browserTextSearch } from "@/lib/providers/googleBrowser";
import { googleBlock, noteGoogleFailure } from "@/lib/providers/googleGuard";
import type { ProviderPref } from "@/lib/retrieval";
import { SOURCE_LABEL } from "@/lib/stats";
import { STATE_TEXT, classifyFetchError, status } from "@/lib/status";
import type { Analysis, LatLng, ProviderId, ServiceStatus, Study } from "@/lib/types";
import { RacingLine } from "../Brand";
import { Btn, Notice, Progress, Segmented, StateBadge, dateTimeAr } from "../ui";
import MatchCount from "./MatchCount";

export interface Draft {
  cityId: string;
  location: { label: string; center: LatLng; method: Study["locationMethod"] } | null;
  activityId: string;
  radiusM: number;
  pref: ProviderPref;
}

interface Props {
  draft: Draft;
  setDraft: (d: Draft) => void;
  onCity: (id: string) => void;
  onAnalyze: () => void;
  onUseOsm: () => void;
  busy: string | null;
  failure: { provider: ProviderId; status: ServiceStatus }[] | null;
  analysis: Analysis | null;
  inCompare: boolean;
  toggleCompare: () => void;
  goto: (s: "evaluate" | "competition") => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

type GeoResult = { label: string; detail: string; location: LatLng };

const PROVIDER_NAME: Record<ProviderId, string> = { "google-server": "Google (الخادم)", "google-browser": "Google (المتصفح)", osm: "OpenStreetMap" };

export default function StudyPanel(p: Props) {
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const city = CITIES.find((c) => c.id === p.draft.cityId) ?? null;

  const search = async () => {
    const text = q.trim();
    if (!text) return;
    setResults(null);
    setSearchErr(null);
    const coords = parseCoordinates(text);
    if (coords) {
      p.setDraft({ ...p.draft, location: { label: "إحداثيات مدخلة", center: coords, method: "coordinates" } });
      return;
    }
    setSearching(true);
    setService("geocoding", "loading");
    const bias = city?.view ?? null;
    const query = city && !text.includes(city.name) ? `${text}، ${city.name}` : text;
    try {
      // البحث عبر Google فقط إن لم يُختر OSM ولم يُوقف Google بعد بلوغ الحد
      const useGoogle = p.draft.pref !== "osm" && !googleBlock("google-browser") && browserPlacesAvailable();
      if (useGoogle) {
        const r = await browserTextSearch(query, bias);
        if (r.ok) {
          setService("geocoding", status(r.results.length ? "ok" : "empty"), { provider: "Google Places (المتصفح)" });
          setResults(r.results);
          return;
        }
        setService("geocoding", r.status, { provider: "Google Places (المتصفح)" });
        noteGoogleFailure("google-browser", r.status);
      }
      const res = await fetch("/api/geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, bias, provider: p.draft.pref === "osm" || googleBlock("google-browser") ? "osm" : undefined }),
      });
      const j = (await res.json()) as { ok: boolean; provider?: string; results?: GeoResult[]; status?: ServiceStatus };
      if (j.ok && j.results) {
        setService("geocoding", status(j.results.length ? "ok" : "empty"), { provider: j.provider === "osm" ? "Nominatim (OpenStreetMap)" : "Google Places (الخادم)" });
        setResults(j.results);
      } else {
        const st = j.status ?? status("unknown");
        setService("geocoding", st);
        setSearchErr(`${STATE_TEXT[st.state]}${st.code ? ` — ${st.code}` : ""}${st.detail ? ` (${st.detail})` : ""}`);
      }
    } catch (e) {
      const st = classifyFetchError(e);
      setService("geocoding", st);
      setSearchErr(`${STATE_TEXT[st.state]}${st.code ? ` — ${st.code}` : ""}`);
    } finally {
      setSearching(false);
    }
  };

  const a = p.analysis;
  return (
    <div className="space-y-6 p-5">
      <div>
        <div className="tag">STEP 01 — LOCATION</div>
        <h2 className="mt-1 text-[22px] font-[800] leading-tight">حدّد الموقع</h2>
      </div>

      <div className="space-y-3">
        <label className="block">
          <span className="label">المدينة</span>
          <select
            value={p.draft.cityId}
            onChange={(e) => p.onCity(e.target.value)}
            className="mt-1.5 w-full border border-line bg-s1 px-3 py-2.5 text-[14px] outline-none focus:border-blue"
          >
            {CITIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span className="label">الحي، الشارع، العنوان، أو الإحداثيات</span>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
            className="mt-1.5 flex border border-line focus-within:border-blue"
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="مثال: حي الملقا، طريق أنس بن مالك، أو 24.81, 46.61"
              className="min-w-0 flex-1 bg-s1 px-3 py-2.5 text-[14px] outline-none placeholder:text-dim"
            />
            <button type="submit" aria-label="بحث" disabled={searching} className="grid w-11 place-items-center border-s border-line bg-s1 text-mute hover:text-ink">
              {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            </button>
          </form>
          {searchErr && <div className="mt-2 text-[12px] text-red">تعذر البحث: {searchErr}</div>}
          {results && (
            <ul className="mt-2 border border-line">
              {results.length === 0 && <li className="px-3 py-2.5 text-[12.5px] text-mute">لا توجد نتائج مطابقة.</li>}
              {results.map((r, i) => (
                <li key={i}>
                  <button
                    onClick={() => {
                      p.setDraft({ ...p.draft, location: { label: r.label, center: r.location, method: "search" } });
                      setResults(null);
                    }}
                    className="flex w-full items-start gap-2 border-b border-line2 px-3 py-2.5 text-start last:border-0 hover:bg-s2"
                  >
                    <MapPin size={14} className="mt-0.5 shrink-0 text-mute" />
                    <span className="min-w-0">
                      <span className="block text-[13px]">{r.label}</span>
                      {r.detail && <span className="block truncate text-[11px] text-dim">{r.detail}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-dim">
            <Crosshair size={12} /> أو انقر مباشرة على الخريطة.
          </p>
        </div>
        {p.draft.location && (
          <div className="border-s-2 border-blue bg-s1 px-3 py-2.5">
            <div className="text-[13.5px] font-bold">{p.draft.location.label}</div>
            <div className="mono mt-0.5 text-[11px] text-mute">{fmtCoord(p.draft.location.center)}</div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="tag">STEP 02 — ACTIVITY & SCOPE</div>
        <label className="block">
          <span className="label">النشاط التجاري</span>
          <select
            value={p.draft.activityId}
            onChange={(e) => p.setDraft({ ...p.draft, activityId: e.target.value })}
            className="mt-1.5 w-full border border-line bg-s1 px-3 py-2.5 text-[14px] outline-none focus:border-blue"
          >
            {ACTIVITIES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span className="label">نطاق الدراسة (نصف القطر)</span>
          <div className="mt-1.5">
            <Segmented
              label="نطاق الدراسة"
              value={p.draft.radiusM}
              onChange={(v) => p.setDraft({ ...p.draft, radiusM: v })}
              options={[500, 1000, 1500, 2000, 3000, 5000].map((r) => ({ value: r, label: <span className="num">{r < 1000 ? `${r}م` : `${r / 1000}كم`}</span> }))}
            />
          </div>
        </div>
        <details className="text-[12.5px]">
          <summary className="cursor-pointer text-mute hover:text-ink">
            مصدر البيانات: <span className="text-ink">{p.draft.pref === "osm" ? "OpenStreetMap مباشرة" : p.draft.pref === "google" ? "Google فقط" : "تلقائي"}</span>
          </summary>
          <div className="mt-2">
            <Segmented
              label="مصدر البيانات"
              value={p.draft.pref}
              onChange={(v) => p.setDraft({ ...p.draft, pref: v })}
              options={[
                { value: "auto", label: "تلقائي" },
                { value: "google", label: "Google فقط" },
                { value: "osm", label: "OpenStreetMap" },
              ]}
            />
            <p className="mt-2 leading-relaxed text-dim">
              التلقائي: Google أولًا (2–3 طلبات)، وعند تعذره أو بلوغ حده يُستخدم OpenStreetMap. اختيار OpenStreetMap لا يرسل أي طلب إلى Google (حتى البحث عن الموقع يتم عبر
              Nominatim). بيانات OSM لا تتضمن التقييمات والأسعار.
            </p>
          </div>
        </details>
      </div>

      <div className="space-y-3">
        <Btn variant="primary" className="w-full !py-3 text-[14px]" disabled={!p.draft.location || !!p.busy} onClick={p.onAnalyze}>
          {p.busy ? <Loader2 size={16} className="animate-spin" /> : null}
          {p.busy ? "جارٍ إعداد التحليل" : "تحليل الموقع"}
        </Btn>
        {a && !p.busy && p.draft.location && !sameAsAnalysis(p.draft, a) && (
          <Notice tone="muted">غيّرت الموقع أو النشاط أو النطاق أو المصدر. النتائج المعروضة تخص التحليل السابق — اضغط «تحليل الموقع» لتحديثها.</Notice>
        )}
        {!p.draft.location && <p className="text-center text-[11.5px] text-dim">حدّد الموقع أولًا.</p>}
        {p.busy && <Progress text={p.busy} />}
        {p.failure && !p.busy && (
          <Notice tone="risk">
            <div className="font-bold">تعذر إكمال التحليل المباشر</div>
            <ul className="mt-1.5 space-y-2">
              {p.failure.map((f) => (
                <li key={f.provider}>
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="text-mute">{PROVIDER_NAME[f.provider]}:</span>
                    <StateBadge state={f.status.state} small />
                  </div>
                  <TechDetail st={f.status} />
                </li>
              ))}
            </ul>
            <div className="mt-1.5 text-mute">لم تُعرض أي نتائج بديلة أو تقديرية.</div>
            {p.draft.pref !== "osm" && (
              <Btn variant="line" className="mt-2.5" onClick={p.onUseOsm}>
                استخدام OpenStreetMap مباشرة
              </Btn>
            )}
          </Notice>
        )}
      </div>

      {a && (
        <div className="space-y-4 border-t border-line pt-5">
          <RacingLine className="w-14" thickness={2} gap={2} />
          <div>
            <div className="tag">ACTIVE STUDY</div>
            <div className="mt-1 text-[17px] font-bold">{a.study.label}</div>
            <div className="mt-0.5 text-[12px] text-mute">
              {activityById(a.study.activityId).label} · <span className="num">{a.study.radiusM.toLocaleString("en-US")}</span> م
            </div>
          </div>
          <MatchCount a={a} refreshing={!!p.busy} selectedId={p.selectedId} onSelect={p.onSelect} />
          <div className="grid grid-cols-2 border border-line">
            {[
              ["مرافق", a.stats.metrics.find((m) => m.key === "facilities_count")?.display ?? "—"],
              ["الاكتمال", `${a.stats.completeness.score}%`],
            ].map(([l, v], i) => (
              <div key={l} className={`p-3 ${i ? "border-s border-line" : ""}`}>
                <div className="label">{l}</div>
                <div className={`num mt-1 font-bold ${v === "غير متوفر" ? "text-[12px] text-mute" : "text-[22px]"}`}>{v}</div>
              </div>
            ))}
          </div>
          <div className="space-y-1 text-[11.5px] text-mute">
            <div>المصدر: {SOURCE_LABEL[a.dataset.provider]}</div>
            <div>
              وقت الجلب: <span className="num">{dateTimeAr(a.dataset.retrievedAt)}</span>
            </div>
            {a.dataset.failedProviders.length > 0 && (
              <div className="text-ink/80">
                تم التحويل لهذا المصدر بعد تعذر: {a.dataset.failedProviders.map((f) => `${PROVIDER_NAME[f.provider]} (${STATE_TEXT[f.status.state]})`).join("، ")}
              </div>
            )}
          </div>
          {a.dataset.provider === "osm" && (
            <Notice tone="muted">بيانات OpenStreetMap لا تتضمن التقييمات ولا أعداد التقييمات ولا الأسعار، لذا المؤشرات المعتمدة عليها غير متوفرة.</Notice>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Btn variant="line" onClick={() => p.goto("evaluate")}>
              تقييم الموقع <ArrowLeft size={14} />
            </Btn>
            <Btn variant="line" onClick={() => p.goto("competition")}>
              المشهد التنافسي <ArrowLeft size={14} />
            </Btn>
          </div>
          <Btn variant="ghost" className="w-full border border-dashed border-line" onClick={p.toggleCompare}>
            {p.inCompare ? <Check size={14} className="text-blue" /> : <Plus size={14} />}
            {p.inCompare ? "مضاف إلى المقارنة" : "إضافة إلى المقارنة"}
          </Btn>
        </div>
      )}
    </div>
  );
}

function sameAsAnalysis(d: Draft, a: Analysis) {
  const c = d.location!.center;
  const pref = a.dataset.provider === "osm" ? ["osm", "auto"] : ["google", "auto"];
  return c.lat === a.study.center.lat && c.lng === a.study.center.lng && d.activityId === a.study.activityId && d.radiusM === a.study.radiusM && pref.includes(d.pref);
}

/** السبب التقني الدقيق: الرمز، الخادم، التفاصيل، وموعد إعادة المحاولة */
function TechDetail({ st }: { st: ServiceStatus }) {
  if (!st.code && !st.detail && !st.retryAfterSec) return null;
  return (
    <div className="mono mt-1 space-y-0.5 border-s border-line ps-2 text-[10.5px] leading-relaxed text-mute" dir="auto">
      {st.code && <div>{st.code}</div>}
      {st.detail && <div className="break-words">{st.detail}</div>}
      {st.retryAfterSec != null && st.retryAfterSec > 0 && (
        <div>
          إعادة المحاولة بعد: <span className="num">{st.retryAfterSec >= 3600 ? `${Math.round(st.retryAfterSec / 3600)} ساعة` : st.retryAfterSec >= 60 ? `${Math.round(st.retryAfterSec / 60)} دقيقة` : `${Math.round(st.retryAfterSec)} ثانية`}</span>
        </div>
      )}
    </div>
  );
}

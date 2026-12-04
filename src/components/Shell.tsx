"use client";
// الهيكل الرئيسي لمنارة: خريطة أولًا، لوحة جانبية قابلة للطي وتغيير العرض، وأقسام بعرض كامل.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BRAND, type SectionId } from "@/lib/brand";
import { activityById } from "@/lib/activities";
import { cityById } from "@/lib/cities";
import { setService } from "@/lib/connection";
import { buildAnalysis, retrieve } from "@/lib/retrieval";
import { reportAiFailures, reportAiSuccess, type ProviderFailure } from "@/lib/aiStatus";
import { STATE_TEXT, classifyFetchError, status } from "@/lib/status";
import type { Analysis, ChatMessage, LatLng, ProviderId, ServiceStatus, StrategicInsights } from "@/lib/types";
import AnalystDrawer from "./AnalystDrawer";
import ErrorBoundary from "./ErrorBoundary";
import MapWorkspace from "./map/MapWorkspace";
import CompetitionPanel from "./panels/CompetitionPanel";
import EvaluationPanel from "./panels/EvaluationPanel";
import StudyPanel, { type Draft } from "./panels/StudyPanel";
import TopBar from "./TopBar";
import CompareView from "./views/CompareView";
import InsightsView, { type InsightsState } from "./views/InsightsView";
import ReportView from "./views/ReportView";

const DRAFT_KEY = "manarah:draft:v2";
const MAX_COMPARE = 4;
const DEFAULT_DRAFT: Draft = { cityId: "riyadh", location: null, activityId: "cafe", radiusM: 1000, pref: "auto" };

export default function Shell({ mapsKey, mapsKeySource, mapId }: { mapsKey: string; mapsKeySource: string; mapId: string }) {
  const [section, setSection] = useState<SectionId>("explore");
  const [draft, setDraftState] = useState<Draft>(DEFAULT_DRAFT);
  const [view, setView] = useState({ center: cityById("riyadh")!.view, zoom: 12, key: "init" });
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [compare, setCompare] = useState<Analysis[]>([]);
  const [insights, setInsights] = useState<Record<string, InsightsState>>({});
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ provider: ProviderId; status: ServiceStatus }[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [panelW, setPanelW] = useState(420);
  const [analystOpen, setAnalystOpen] = useState(false);
  const [serverGoogle, setServerGoogle] = useState(false);
  const [probing, setProbing] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // استعادة مسودة الإدخال فقط (لا تُخزَّن بيانات المزوّد في المتصفح)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = { ...DEFAULT_DRAFT, ...(JSON.parse(raw) as Partial<Draft>) };
        setDraftState(d);
        const c = cityById(d.cityId);
        if (d.location) setView({ center: d.location.center, zoom: 14, key: `restore` });
        else if (c) setView({ center: c.view, zoom: 12, key: `restore` });
      }
    } catch {}
  }, []);
  const setDraft = useCallback((d: Draft) => {
    setDraftState((prev) => {
      if (d.location && d.location.center !== prev.location?.center) setView({ center: d.location.center, zoom: 14, key: `loc:${Date.now()}` });
      return d;
    });
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {}
  }, []);

  // الاتصال والإعدادات عند التحميل فقط — بدون استطلاع دوري
  useEffect(() => {
    const net = () => setService("internet", navigator.onLine ? "ok" : "offline");
    net();
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { config?: { env?: Record<string, { present?: boolean }>; ai?: { configured?: boolean } } }) => {
        const env = j.config?.env ?? {};
        const g = !!env.GOOGLE_MAPS_API_KEY?.present;
        setServerGoogle(g);
        if (!env.GEMINI_API_KEY?.present) setService("gemini", status("not_configured", { code: "GEMINI_API_KEY" }));
        if (!env.OPENROUTER_API_KEY?.present) setService("openrouter", status("not_configured", { code: "OPENROUTER_API_KEY" }));
      })
      .catch((e) => setService("internet", classifyFetchError(e)));
    return () => {
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, []);

  const probe = async () => {
    setProbing(true);
    try {
      const r = await fetch("/api/health?probe=1", { cache: "no-store" });
      const j = (await r.json()) as {
        ok?: boolean;
        status?: ServiceStatus;
        probes?: { gemini: { status: ServiceStatus }; openrouter?: { status: ServiceStatus; freeModels?: number }; placesServer: ServiceStatus; osm: ServiceStatus };
      };
      if (j.probes) {
        setService("gemini", j.probes.gemini.status);
        if (j.probes.openrouter) setService("openrouter", j.probes.openrouter.status);
        if (serverGoogle) setService("places", j.probes.placesServer, { provider: "Google Places API (New) — الخادم" });
        setService("osm", j.probes.osm);
      } else if (j.status) setService("internet", j.status);
      setService("internet", "ok");
    } catch (e) {
      setService("internet", classifyFetchError(e));
    } finally {
      setProbing(false);
    }
  };

  // التحليل يبدأ بزر «تحليل الموقع» فقط — لا جلب تلقائي عند تغيير النشاط أو النطاق (توفيرًا للحصة)
  const analyze = async (override?: Partial<Draft>) => {
    const draft = { ...draftRef.current, ...override };
    if (!draft.location) return;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setFailure(null);
    setBusy("جارٍ التحضير");
    setSelectedId(null);
    const study = {
      label: draft.location.label,
      center: draft.location.center,
      radiusM: draft.radiusM,
      activityId: draft.activityId,
      cityId: draft.cityId,
      locationMethod: draft.location.method,
    };
    try {
      const r = await retrieve(study, { pref: draft.pref, serverGoogle, signal: c.signal, onStep: setBusy });
      if (c.signal.aborted) return;
      if ("failed" in r) {
        setFailure(r.failed);
        // لا نُبقي أعدادًا لموقع/نشاط/نطاق مختلف عمّا طُلب
        setAnalysis((cur) => (cur && sameStudy(cur.study, study) ? cur : null));
        return;
      }
      const a = buildAnalysis(study, r);
      setAnalysis(a);
      setView({ center: study.center, zoom: zoomFor(study.radiusM), key: a.id });
    } finally {
      if (ctrl.current === c) {
        setBusy(null);
        ctrl.current = null;
      }
    }
  };

  const generateInsights = async () => {
    const a = analysis;
    if (!a) return;
    setInsights((s) => ({ ...s, [a.id]: { status: "loading" } }));
    setService("gemini", "loading");
    try {
      const r = await fetch("/api/ai/insights", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: a }) });
      const j = (await r.json().catch(() => null)) as {
        ok: boolean;
        insights?: StrategicInsights;
        generatedAt?: string;
        status?: ServiceStatus;
        model?: string;
        provider?: "gemini" | "openrouter";
        failures?: ProviderFailure[];
      } | null;
      if (j?.ok && j.insights) {
        reportAiSuccess(j.provider ?? "gemini", j.model ?? "", j.failures);
        setInsights((s) => ({ ...s, [a.id]: { status: "ok", data: j.insights, generatedAt: j.generatedAt } }));
      } else {
        const st = j?.status ?? status(r.status === 429 ? "rate_limited" : "outage", { code: `HTTP ${r.status}` });
        reportAiFailures(j?.failures, st);
        setInsights((s) => ({ ...s, [a.id]: { status: "error", error: st } }));
      }
    } catch (e) {
      const st = classifyFetchError(e);
      setService("gemini", st);
      setInsights((s) => ({ ...s, [a.id]: { status: "error", error: st } }));
    }
  };

  const inCompare = !!analysis && compare.some((x) => x.id === analysis.id);
  const toggleCompare = () => {
    if (!analysis) return;
    setCompare((l) => (l.some((x) => x.id === analysis.id) ? l.filter((x) => x.id !== analysis.id) : [...l, analysis].slice(-MAX_COMPARE)));
  };

  const onCity = (id: string) => {
    const c = cityById(id);
    setDraft({ ...draft, cityId: id, location: null });
    if (c) setView({ center: c.view, zoom: 12, key: `city:${id}:${Date.now()}` });
  };
  const onPick = (p: LatLng) => setDraft({ ...draft, location: { label: "موقع محدد على الخريطة", center: p, method: "map" } });

  // تغيير عرض اللوحة بالسحب
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelW;
    const move = (ev: PointerEvent) => setPanelW(Math.min(640, Math.max(340, startW + (startX - ev.clientX))));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const mapSection = section === "explore" || section === "evaluate" || section === "competition";
  const panel =
    section === "explore" ? (
      <StudyPanel
        draft={draft}
        setDraft={setDraft}
        onCity={onCity}
        onAnalyze={() => analyze()}
        onUseOsm={() => {
          setDraft({ ...draft, pref: "osm" });
          analyze({ pref: "osm" });
        }}
        busy={busy}
        failure={failure}
        analysis={analysis}
        inCompare={inCompare}
        toggleCompare={toggleCompare}
        goto={setSection}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />
    ) : section === "evaluate" ? (
      <EvaluationPanel a={analysis} />
    ) : (
      <CompetitionPanel a={analysis} selectedId={selectedId} onSelect={setSelectedId} />
    );

  const studyCircle = analysis ? { center: analysis.study.center, radiusM: analysis.study.radiusM } : draft.location ? { center: draft.location.center, radiusM: draft.radiusM } : null;
  const chat = analysis ? chats[analysis.id] ?? [] : [];

  return (
    <div className="flex h-dvh flex-col bg-track text-ink">
      <h1 className="sr-only">
        {BRAND.nameAr} — {BRAND.descriptionAr}
      </h1>
      {!fullscreen && (
        <TopBar
          section={section}
          setSection={setSection}
          compareCount={compare.length}
          analystOpen={analystOpen}
          toggleAnalyst={() => setAnalystOpen((o) => !o)}
          onProbe={probe}
          probing={probing}
        />
      )}
      <div className="relative flex min-h-0 flex-1">
        <main className="relative flex min-h-0 min-w-0 flex-1 max-lg:flex-col">
          {mapSection ? (
            <>
              <div className={`relative min-h-0 flex-1 ${fullscreen ? "" : "max-lg:h-[46vh] max-lg:flex-none"}`}>
                <MapWorkspace
                  apiKey={mapsKey}
                  mapId={mapId}
                  keySource={mapsKeySource}
                  view={view}
                  study={studyCircle}
                  records={analysis?.dataset.records ?? []}
                  provider={analysis?.dataset.provider ?? null}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  picking={section === "explore" && !busy}
                  onPick={onPick}
                  fullscreen={fullscreen}
                  onFullscreen={setFullscreen}
                  activity={activityById(analysis?.study.activityId ?? draft.activityId)}
                />
              </div>
              {!fullscreen && (
                <div
                  className="relative flex min-h-0 shrink-0 border-line max-lg:flex-1 max-lg:border-t lg:border-s"
                  style={{ width: collapsed ? 0 : undefined, ["--pw" as string]: `${panelW}px` }}
                >
                  <button
                    onClick={() => setCollapsed((c) => !c)}
                    aria-label={collapsed ? "إظهار اللوحة" : "طي اللوحة"}
                    className="absolute -start-6 top-3 z-20 flex h-10 w-6 items-center justify-center border border-line bg-track text-mute hover:text-ink max-lg:hidden"
                  >
                    {collapsed ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
                  </button>
                  {!collapsed && (
                    <>
                      <div onPointerDown={startResize} role="separator" aria-orientation="vertical" aria-label="تغيير عرض اللوحة" className="absolute inset-y-0 start-0 z-10 w-1.5 cursor-col-resize hover:bg-blue/40 max-lg:hidden" />
                      <div key={section} className="w-full overflow-y-auto lg:w-[var(--pw)]">{panel}</div>
                    </>
                  )}
                </div>
              )}
            </>
          ) : (
            <div key={section} className="min-h-0 flex-1 overflow-y-auto">
              <ErrorBoundary label="هذا القسم">
              {section === "compare" ? (
                <CompareView
                  items={compare}
                  onOpen={(a) => {
                    setAnalysis(a);
                    setView({ center: a.study.center, zoom: zoomFor(a.study.radiusM), key: `open:${a.id}` });
                    setSection("evaluate");
                  }}
                  onRemove={(id) => setCompare((l) => l.filter((x) => x.id !== id))}
                />
              ) : section === "insights" ? (
                <InsightsView a={analysis} state={analysis ? insights[analysis.id] : undefined} onGenerate={generateInsights} />
              ) : (
                <ReportView a={analysis} insights={analysis ? insights[analysis.id] : undefined} comparison={compare} />
              )}
              </ErrorBoundary>
            </div>
          )}
        </main>
        {analystOpen && !fullscreen && (
          <div className="z-30 w-[400px] shrink-0 max-lg:fixed max-lg:bottom-0 max-lg:end-0 max-lg:top-[52px] max-md:w-full">
            <ErrorBoundary label="المحلل الاستراتيجي" onClose={() => setAnalystOpen(false)}>
              <AnalystDrawer
                active={analysis}
                comparison={compare.some((x) => x.id === analysis?.id) ? compare : analysis ? [analysis, ...compare].slice(0, MAX_COMPARE) : compare}
                messages={chat}
                setMessages={(m) => {
                  if (analysis) setChats((s) => ({ ...s, [analysis.id]: m }));
                }}
                onClose={() => setAnalystOpen(false)}
              />
            </ErrorBoundary>
          </div>
        )}
      </div>
      {busy && <span className="sr-only" role="status">{busy}</span>}
      {failure && !busy && <span className="sr-only" role="alert">{failure.map((f) => STATE_TEXT[f.status.state]).join("، ")}</span>}
    </div>
  );
}

function sameStudy(a: { center: LatLng; radiusM: number; activityId: string }, b: { center: LatLng; radiusM: number; activityId: string }) {
  return a.center.lat === b.center.lat && a.center.lng === b.center.lng && a.radiusM === b.radiusM && a.activityId === b.activityId;
}

function zoomFor(r: number) {
  return r <= 500 ? 15 : r <= 1000 ? 14 : r <= 2000 ? 13 : 12;
}

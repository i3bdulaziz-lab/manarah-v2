"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  Circle,
  ColorScheme,
  Map,
  Marker,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
  type MapMouseEvent,
} from "@vis.gl/react-google-maps";
import { MarkerClusterer, type Renderer } from "@googlemaps/markerclusterer";
import { ExternalLink, Layers, Maximize2, Minimize2, X } from "lucide-react";
import { FACILITY_LABELS, PRICE_LABELS } from "@/lib/activities";
import { setService } from "@/lib/connection";
import { offset } from "@/lib/geo";
import { SOURCE_LABEL, isHighRated } from "@/lib/stats";
import { status } from "@/lib/status";
import type { LatLng, PlaceRecord, ProviderId } from "@/lib/types";
import { explainMapsError, useGoogleMapsErrors } from "../mapsErrors";

export interface Layers {
  competitors: boolean;
  related: boolean;
  facilities: boolean;
  transit: boolean;
}

interface Props {
  apiKey: string;
  mapId: string;
  keySource: string;
  view: { center: LatLng; zoom: number; key: string };
  study: { center: LatLng; radiusM: number } | null;
  records: PlaceRecord[];
  provider: ProviderId | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  picking: boolean;
  onPick: (p: LatLng) => void;
  fullscreen: boolean;
  onFullscreen: (v: boolean) => void;
  /** اسم النشاط (جمع/مفرد) لعناوين الطبقات والمفتاح */
  activity: { label: string; singular: string } | null;
}

const C = { blue: "#33A0D1", navy: "#373485", white: "#FFFFFF", gray: "#A0A0A0", track: "#141414" };

export default function MapWorkspace(props: Props) {
  const [mapType, setMapType] = useState<"roadmap" | "hybrid">("roadmap");
  const [layers, setLayers] = useState<Layers>({ competitors: true, related: false, facilities: true, transit: true });
  const [layersOpen, setLayersOpen] = useState(false);
  const visible = useMemo(
    () =>
      props.records.filter((r) =>
        r.role === "direct" ? layers.competitors : r.role === "indirect" ? layers.related : r.role === "facility" ? layers.facilities : layers.transit
      ),
    [props.records, layers]
  );
  const selected = props.records.find((r) => r.id === props.selectedId) ?? null;

  if (!props.apiKey) {
    return (
      <div className="absolute inset-0 grid place-items-center bg-[#101010] p-6">
        <div className="max-w-md border-s-2 border-red bg-s1 p-5">
          <div className="text-[15px] font-bold">الخريطة غير متاحة — يتطلب إعداد الخدمة</div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-mute">
            لم يصل مفتاح الخريطة إلى التطبيق (<span className="mono text-[11px]">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</span>). يمكنك تحديد الموقع بالبحث أو بالإحداثيات،
            وسيُستخدم مصدر البيانات المتاح. راجع <a className="text-blue underline" href="/api/health" target="_blank">صفحة التشخيص</a>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <APIProvider apiKey={props.apiKey} language="ar" region="SA" libraries={["places", "marker"]}>
      <MapsStatusReporter />
      <GoogleMapInner {...props} mapType={mapType} visible={visible} />

      {/* أدوات الخريطة (يسار أعلى — بعيدًا عن شعار Google وحقوقه في الأسفل) */}
      <div className="no-print absolute start-auto end-3 top-3 flex items-start gap-2" style={{ insetInlineEnd: 12 }}>
        <div className="flex border border-line bg-track/95 text-[12px]">
          {(
            [
              ["roadmap", "خريطة"],
              ["hybrid", "قمر صناعي"],
            ] as const
          ).map(([k, l], i) => (
            <button
              key={k}
              onClick={() => setMapType(k)}
              aria-pressed={mapType === k}
              className={`px-3 py-1.5 ${i ? "border-s border-line" : ""} ${mapType === k ? "bg-ink font-bold text-black" : "text-mute hover:text-ink"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="relative">
          <button
            onClick={() => setLayersOpen((o) => !o)}
            aria-expanded={layersOpen}
            aria-label="الطبقات"
            className="grid size-[31px] place-items-center border border-line bg-track/95 text-mute hover:text-ink"
          >
            <Layers size={15} />
          </button>
          {layersOpen && (
            <div className="absolute end-0 top-9 z-10 w-48 border border-line bg-track p-2 text-[12.5px]">
              {(
                [
                  ["competitors", props.activity ? `${props.activity.label} (المحتسبة)` : "المنشآت المطابقة"],
                  ["related", "منشآت ذات صلة (غير محتسبة)"],
                  ["facilities", "المرافق المحيطة"],
                  ["transit", "النقل العام"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 px-1.5 py-1.5 hover:bg-s2">
                  <input type="checkbox" className="accent-[#33A0D1]" checked={layers[k]} onChange={(e) => setLayers({ ...layers, [k]: e.target.checked })} />
                  {l}
                </label>
              ))}
            </div>
          )}
        </div>
        <button
          onClick={() => props.onFullscreen(!props.fullscreen)}
          aria-label={props.fullscreen ? "إنهاء ملء الشاشة" : "ملء الشاشة"}
          className="grid size-[31px] place-items-center border border-line bg-track/95 text-mute hover:text-ink"
        >
          {props.fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      </div>

      <MapErrors keySource={props.keySource} legacyForced={props.mapId.toLowerCase() === "none"} />

      {selected && <PlaceCard r={selected} singular={props.activity?.singular ?? "منشأة"} onClose={() => props.onSelect(null)} />}

      <Legend provider={props.provider} hasRecords={props.records.length > 0} picking={props.picking && !props.study} singular={props.activity?.singular ?? "منشأة"} showRelated={layers.related} />
    </APIProvider>
  );
}

/* ----------------------------- الخريطة نفسها ----------------------------- */

function GoogleMapInner(props: Props & { mapType: "roadmap" | "hybrid"; visible: PlaceRecord[] }) {
  const errors = useGoogleMapsErrors();
  const legacy = props.mapId.toLowerCase() === "none" || errors.some((e) => e.mapIdIssue);
  const common = {
    defaultCenter: props.view.center,
    defaultZoom: props.view.zoom,
    mapTypeId: props.mapType,
    gestureHandling: "greedy" as const,
    disableDefaultUI: true,
    zoomControl: true,
    clickableIcons: false,
    draggableCursor: props.picking ? "crosshair" : undefined,
    onClick: (e: MapMouseEvent) => {
      const ll = e.detail.latLng;
      if (props.picking && ll) props.onPick({ lat: ll.lat, lng: ll.lng });
      else props.onSelect(null);
    },
    className: "absolute inset-0",
  };
  const children = (
    <>
      <ViewSync view={props.view} study={props.study} />
      {props.study && (
        <>
          <Circle
            center={props.study.center}
            radius={props.study.radiusM}
            strokeColor={C.blue}
            strokeOpacity={0.95}
            strokeWeight={1.5}
            fillColor={C.blue}
            fillOpacity={0.045}
            clickable={false}
          />
          {legacy ? (
            <Marker position={props.study.center} zIndex={2000} icon={squareSymbol()} title="الموقع المدروس" />
          ) : (
            <AdvancedMarker position={props.study.center} zIndex={2000} title="الموقع المدروس">
              <div className="grid size-[22px] place-items-center border-2 border-blue bg-track">
                <div className="size-[10px] bg-white" />
              </div>
            </AdvancedMarker>
          )}
        </>
      )}
      <MarkerLayer records={props.visible} legacy={legacy} selectedId={props.selectedId} onSelect={props.onSelect} />
    </>
  );
  return legacy ? (
    <Map key="legacy" {...common} styles={DARK_STYLES}>
      {children}
    </Map>
  ) : (
    <Map key="vector" {...common} mapId={props.mapId} colorScheme={ColorScheme.DARK}>
      {children}
    </Map>
  );
}

function ViewSync({ view, study }: { view: Props["view"]; study: Props["study"] }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo(view.center);
    map.setZoom(view.zoom);
  }, [map, view.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!map || !study) return;
    const ne = offset(study.center, study.radiusM * 1.5, Math.PI / 4);
    const sw = offset(study.center, study.radiusM * 1.5, (5 * Math.PI) / 4);
    map.fitBounds({ north: ne.lat, east: ne.lng, south: sw.lat, west: sw.lng }, 24);
  }, [map, study?.center.lat, study?.center.lng, study?.radiusM]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/* ----------------------------- العلامات والتجميع ----------------------------- */

function markerElement(r: PlaceRecord, selected: boolean): HTMLElement {
  const el = document.createElement("div");
  const s = el.style;
  s.boxSizing = "border-box";
  s.cursor = "pointer";
  s.transform = "translateY(50%)";
  if (r.role === "direct") {
    const hi = isHighRated(r);
    const size = selected ? 18 : hi ? 15 : 12;
    Object.assign(s, { width: `${size}px`, height: `${size}px`, borderRadius: "50%", background: C.blue, border: hi || selected ? `2px solid ${C.white}` : `1.5px solid ${C.track}` });
  } else if (r.role === "indirect") {
    const size = selected ? 17 : 12;
    Object.assign(s, { width: `${size}px`, height: `${size}px`, borderRadius: "50%", background: C.navy, border: `2px solid ${selected ? C.white : "#bdbbe6"}` });
  } else if (r.role === "facility") {
    const size = selected ? 13 : 9;
    Object.assign(s, { width: `${size}px`, height: `${size}px`, background: C.gray, border: `1.5px solid ${selected ? C.white : C.track}` });
  } else {
    const size = selected ? 15 : 11;
    Object.assign(s, { width: `${size}px`, height: `${size}px`, background: C.white, clipPath: "polygon(50% 0, 100% 100%, 0 100%)" });
  }
  el.title = r.name || "غير متوفر";
  return el;
}

function legacySymbol(r: PlaceRecord, selected: boolean): google.maps.Symbol {
  if (r.role === "facility") return { path: "M -1 -1 L 1 -1 L 1 1 L -1 1 z", scale: selected ? 6 : 4.5, fillColor: C.gray, fillOpacity: 1, strokeColor: C.track, strokeWeight: 1.5 };
  if (r.role === "transit") return { path: "M 0 -1.2 L 1.1 0.9 L -1.1 0.9 z", scale: selected ? 7 : 5.5, fillColor: C.white, fillOpacity: 1, strokeWeight: 0 };
  const hi = r.role === "direct" && isHighRated(r);
  return {
    path: 0,
    scale: selected ? 9 : hi ? 7.5 : 6,
    fillColor: r.role === "indirect" ? C.navy : C.blue,
    fillOpacity: 1,
    strokeColor: hi || selected ? C.white : r.role === "indirect" ? "#bdbbe6" : C.track,
    strokeWeight: hi || selected || r.role === "indirect" ? 2 : 1.5,
  };
}
const squareSymbol = (): google.maps.Symbol => ({ path: "M -1 -1 L 1 -1 L 1 1 L -1 1 z", scale: 7, fillColor: C.white, fillOpacity: 1, strokeColor: C.blue, strokeWeight: 3 });

function clusterRenderer(legacy: boolean, markerLib: google.maps.MarkerLibrary | null): Renderer {
  return {
    render: ({ count, position }) => {
      if (legacy || !markerLib) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34"><rect x="1" y="1" width="32" height="32" fill="#141414" stroke="#33A0D1" stroke-width="2"/><text x="17" y="22" text-anchor="middle" font-family="Inter,Arial" font-size="13" font-weight="700" fill="#fff">${count}</text></svg>`;
        return new google.maps.Marker({ position, icon: { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, anchor: new google.maps.Point(17, 17) }, zIndex: 900 + count });
      }
      const el = document.createElement("div");
      Object.assign(el.style, {
        minWidth: "32px",
        height: "32px",
        padding: "0 6px",
        display: "grid",
        placeItems: "center",
        background: C.track,
        border: `2px solid ${C.blue}`,
        color: C.white,
        font: "700 13px Inter, sans-serif",
        transform: "translateY(50%)",
      });
      el.textContent = String(count);
      el.title = `${count} منشأة متقاربة — قرّب للتفاصيل`;
      return new markerLib.AdvancedMarkerElement({ position, content: el, zIndex: 900 + count });
    },
  };
}

function MarkerLayer({ records, legacy, selectedId, onSelect }: { records: PlaceRecord[]; legacy: boolean; selectedId: string | null; onSelect: (id: string) => void }) {
  const map = useMap();
  const markerLib = useMapsLibrary("marker");
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!map || (!legacy && !markerLib)) return;
    type AnyMarker = google.maps.Marker | google.maps.marker.AdvancedMarkerElement;
    const make = (r: PlaceRecord): AnyMarker => {
      const sel = r.id === selectedId;
      const z = r.role === "direct" ? 600 : r.role === "indirect" ? 500 : r.role === "transit" ? 300 : 200;
      if (legacy) {
        const m = new google.maps.Marker({ position: r.location, icon: legacySymbol(r, sel), zIndex: sel ? 1500 : z, title: r.name || "غير متوفر" });
        m.addListener("click", () => onSelectRef.current(r.id));
        return m;
      }
      const m = new markerLib!.AdvancedMarkerElement({ position: r.location, content: markerElement(r, sel), zIndex: sel ? 1500 : z, title: r.name || "غير متوفر" });
      m.addListener("click", () => onSelectRef.current(r.id));
      return m;
    };
    const comps = records.filter((r) => r.role === "direct" || r.role === "indirect").map(make);
    const others = records.filter((r) => r.role === "facility" || r.role === "transit").map(make);
    const clusterer = new MarkerClusterer({ map, markers: comps, renderer: clusterRenderer(legacy, markerLib) });
    for (const m of others) {
      if (m instanceof google.maps.Marker) m.setMap(map);
      else m.map = map;
    }
    return () => {
      clusterer.clearMarkers();
      clusterer.setMap(null);
      for (const m of others) {
        if (m instanceof google.maps.Marker) m.setMap(null);
        else m.map = null;
      }
    };
  }, [map, markerLib, legacy, records, selectedId]);
  return null;
}

/* ----------------------------- عناصر فوق الخريطة ----------------------------- */

function Legend({ provider, hasRecords, picking, singular, showRelated }: { provider: ProviderId | null; hasRecords: boolean; picking: boolean; singular: string; showRelated: boolean }) {
  return (
    // بعيدًا عن شعار Google (أسفل يسار) وروابط الشروط (أسفل يمين): نرفع المفتاح فوقهما
    <div className="no-print pointer-events-none absolute inset-x-3 bottom-[34px] flex flex-wrap items-end justify-between gap-2">
      {hasRecords ? (
        <div className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 border border-line bg-track/95 px-3 py-2 text-[11.5px] text-mute">
          <LegendItem shape={<span className="grid size-3 place-items-center border-2 border-blue bg-track"><span className="size-1 bg-white" /></span>} label="الموقع المدروس" />
          <LegendItem shape={<span className="size-3 rounded-full bg-blue" />} label={`${singular} (محتسب في العدد)`} />
          <LegendItem shape={<span className="size-3.5 rounded-full border-2 border-white bg-blue" />} label="مرتفع التقييم (≥4.5 و100+ تقييم)" />
          {showRelated && <LegendItem shape={<span className="size-3 rounded-full border-2 border-[#bdbbe6] bg-navy" />} label="ذات صلة (غير محتسبة)" />}
          <LegendItem shape={<span className="size-2.5 bg-mute" />} label="مرفق محيط" />
          <LegendItem shape={<span className="size-3 bg-white [clip-path:polygon(50%_0,100%_100%,0_100%)]" />} label="نقل عام" />
        </div>
      ) : (
        <span />
      )}
      <div className="pointer-events-auto flex flex-col items-end gap-1">
        {picking && <div className="border border-blue bg-track/95 px-3 py-1.5 text-[12px]">انقر على الخريطة لتحديد الموقع</div>}
        {provider === "osm" && (
          <div className="bg-track/95 px-2 py-1 text-[10.5px] text-mute">
            بيانات المنشآت ©{" "}
            <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              OpenStreetMap contributors
            </a>{" "}
            (ODbL)
          </div>
        )}
      </div>
    </div>
  );
}

function LegendItem({ shape, label }: { shape: React.ReactNode; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      {shape}
      {label}
    </span>
  );
}

function PlaceCard({ r, singular, onClose }: { r: PlaceRecord; singular: string; onClose: () => void }) {
  const role = r.role === "direct" ? `${singular} — محتسب في العدد` : r.role === "indirect" ? "ذات صلة — غير محتسبة" : r.role === "transit" ? "نقل عام" : r.facilityKind ? FACILITY_LABELS[r.facilityKind] : "مرفق";
  return (
    <div className="no-print absolute start-3 top-3 z-10 w-[280px] border border-line bg-track p-3.5" style={{ insetInlineStart: 12 }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="tag !text-[9.5px]">{role}</div>
          <div className="mt-1 text-[14px] font-bold leading-snug">{r.name || "الاسم غير متوفر"}</div>
        </div>
        <button onClick={onClose} aria-label="إغلاق" className="text-mute hover:text-ink">
          <X size={16} />
        </button>
      </div>
      {(r.role === "direct" || r.role === "indirect") && (
        <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-2.5 text-[11px]">
          <div>
            <dt className="text-mute">التقييم</dt>
            <dd className="num mt-0.5 text-[15px] font-bold">{r.rating == null ? <span className="text-[11px] font-normal text-mute [font-family:var(--font-ar)]">غير متوفر</span> : r.rating.toFixed(1)}</dd>
          </div>
          <div>
            <dt className="text-mute">عدد التقييمات</dt>
            <dd className="num mt-0.5 text-[15px] font-bold">{r.ratingCount == null ? <span className="text-[11px] font-normal text-mute [font-family:var(--font-ar)]">غير متوفر</span> : r.ratingCount.toLocaleString("en-US")}</dd>
          </div>
          <div>
            <dt className="text-mute">السعر</dt>
            <dd className="mt-0.5 text-[12px] font-bold">{r.priceLevel == null ? <span className="font-normal text-mute">غير متوفر</span> : PRICE_LABELS[r.priceLevel]}</dd>
          </div>
        </dl>
      )}
      <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-[11px] text-mute">
        <span>
          <span className="num">{r.distanceM.toLocaleString("en-US")}</span> م (مستقيم)
        </span>
        {r.mapsUri && (
          <a href={r.mapsUri} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-blue hover:underline">
            {r.source === "osm" ? "OpenStreetMap" : "Google Maps"} <ExternalLink size={11} />
          </a>
        )}
      </div>
      <div className="mt-1 text-[10px] text-dim">المصدر: {SOURCE_LABEL[r.source]}</div>
    </div>
  );
}

/* ----------------------------- الحالة والأخطاء ----------------------------- */

function MapsStatusReporter() {
  const st = useApiLoadingStatus();
  useEffect(() => {
    if (st === APILoadingStatus.LOADED) setService("maps", status("ok"));
    else if (st === APILoadingStatus.LOADING) setService("maps", status("loading"));
    else if (st === APILoadingStatus.AUTH_FAILURE) setService("maps", status("unauthorized", { code: "AUTH_FAILURE" }));
    else if (st === APILoadingStatus.FAILED) setService("maps", status("network", { code: "SCRIPT_LOAD_FAILED" }));
  }, [st]);
  return null;
}

function MapErrors({ keySource, legacyForced }: { keySource: string; legacyForced: boolean }) {
  const errors = useGoogleMapsErrors();
  const st = useApiLoadingStatus();
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    const e = errors.find((x) => x.level === "error" && !x.mapIdIssue);
    if (e) setService("maps", status(/Referer|Unauthorized|ApiNotActivated|ApiTarget/i.test(e.code) ? "unauthorized" : /InvalidKey|MissingKey|Expired/i.test(e.code) ? "invalid_credentials" : /Billing/i.test(e.code) ? "billing" : /OverQuota/i.test(e.code) ? "quota_exhausted" : "unknown", { code: e.code }));
  }, [errors]);
  const shown = errors.filter((e) => e.level === "error" && !hidden.includes(e.code) && !(e.mapIdIssue && !legacyForced));
  const auth = st === APILoadingStatus.AUTH_FAILURE;
  if (!shown.length && !auth) return null;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="no-print absolute inset-x-3 top-14 z-10 mx-auto max-w-lg space-y-2">
      {auth && !shown.length && (
        <div className="border-s-2 border-red bg-track p-3 text-[12.5px]">
          <div className="font-bold">رفضت Google مفتاح الخريطة</div>
          <div className="mt-1 text-mute">مصدر المفتاح: <span className="mono text-[11px]">{keySource}</span></div>
        </div>
      )}
      {shown.map((e) => {
        const ex = explainMapsError(e.code, origin);
        return (
          <div key={e.code} className="border-s-2 border-red bg-track p-3 text-[12.5px]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="mono text-[11px] text-red">{e.code}</div>
                <div className="mt-1 font-bold">{ex.title}</div>
              </div>
              <button onClick={() => setHidden((h) => [...h, e.code])} aria-label="إخفاء" className="text-mute hover:text-ink">
                <X size={14} />
              </button>
            </div>
            {ex.fix && <div className="mt-1 text-mute">الحل: {ex.fix}</div>}
          </div>
        );
      })}
    </div>
  );
}

/** نمط داكن للخريطة التقليدية (عند تعذر Map ID) */
const DARK_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ color: "#1b1b1b" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9a9a9a" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#141414" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2c2c2c" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3a3a3a" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0f1418" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#232323" }] },
];

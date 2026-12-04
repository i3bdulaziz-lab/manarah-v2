"use client";

import { useMemo, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { PRICE_LABELS, activityById } from "@/lib/activities";
import { HIGH_RATED, SOURCE_LABEL, competitorsOf, isHighRated, relatedOf } from "@/lib/stats";
import type { Analysis } from "@/lib/types";
import { HBars, RadialPlot } from "../charts";
import { Btn, Empty, Notice, SectionHead } from "../ui";
import { downloadCsv } from "../csv";

type Filter = "all" | "high" | "related";
type Sort = "distance" | "rating" | "count";

export default function CompetitionPanel({
  a,
  selectedId,
  onSelect,
}: {
  a: Analysis | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("distance");
  const list = useMemo(() => {
    if (!a) return [];
    const C = filter === "related" ? relatedOf(a.dataset) : competitorsOf(a.dataset).filter((r) => (filter === "high" ? isHighRated(r) : true));
    return C.sort((x, y) =>
      sort === "distance" ? x.distanceM - y.distanceM : sort === "rating" ? (y.rating ?? -1) - (x.rating ?? -1) : (y.ratingCount ?? -1) - (x.ratingCount ?? -1)
    );
  }, [a, filter, sort]);

  if (!a)
    return (
      <div className="p-5">
        <Empty title="لا يوجد تحليل بعد">ابدأ من «استكشاف السوق» لعرض المشهد التنافسي.</Empty>
      </div>
    );
  const src = SOURCE_LABEL[a.dataset.provider];
  const dist = (k: string) => a.stats.distributions.find((d) => d.key === k)!;
  const C = competitorsOf(a.dataset);
  const P = activityById(a.study.activityId).label;
  const relatedCount = relatedOf(a.dataset).length;
  const capped = a.dataset.queries.some((q) => q.purpose.startsWith("competitors") && q.capped);

  return (
    <div className="space-y-7 p-5">
      <div>
        <div className="tag">COMPETITIVE LANDSCAPE</div>
        <h2 className="mt-1 text-[22px] font-[800]">المشهد التنافسي</h2>
        <p className="mt-1 text-[12.5px] text-mute">
          {a.study.label} · {P}: <span className="num font-bold text-ink">{C.length}</span> داخل الدائرة
        </p>
      </div>

      {C.length === 0 ? (
        <Empty title="لم يتم العثور على نتائج ضمن نطاق البحث.">غياب النتائج لدى المصدر لا يعني بالضرورة غياب المنشآت؛ قد تكون التغطية محدودة.</Empty>
      ) : (
        <>
          {capped && (
            <Notice tone="muted">
              بلغ المصدر الحد الأقصى للنتائج في أحد الطلبات. الأرقام تمثل ما أُرجع فقط، وقد توجد منشآت أخرى في النطاق.
            </Notice>
          )}
          <section className="space-y-3">
            <SectionHead no="01" title="كيف تتوزع المنشآت حول الموقع" />
            <div className="flex justify-center">
              <RadialPlot records={a.dataset.records} radiusM={a.study.radiusM} selectedId={selectedId} onSelect={onSelect} />
            </div>
          </section>

          <section className="space-y-5">
            <SectionHead no="02" title="التوزيعات" />
            <HBars d={dist("distance")} source={src} minTotal={1} />
            {a.dataset.fields.rating ? (
              <>
                <HBars d={dist("rating")} source={src} />
                <HBars d={dist("rating_count")} source={src} color="var(--color-ink)" />
                <HBars d={dist("price")} source={src} color="#5d5aa8" />
              </>
            ) : (
              <Notice tone="muted">التقييمات والأسعار غير متوفرة لدى المصدر الحالي ({src}).</Notice>
            )}
          </section>

          <section className="space-y-3">
            <SectionHead
              no="03"
              title={`${P} المرصودة`}
              aside={
                <Btn
                  className="!px-0 !py-0 text-[12px]"
                  onClick={() =>
                    downloadCsv(
                      `manarah-competitors-${a.study.activityId}.csv`,
                      ["الاسم", "التصنيف", "التقييم", "عدد التقييمات", "السعر", "المسافة (م)", "خط العرض", "خط الطول", "المصدر"],
                      C.map((r) => [
                        r.name || "غير متوفر",
                        "مطابق ومحتسب",
                        r.rating ?? "غير متوفر",
                        r.ratingCount ?? "غير متوفر",
                        r.priceLevel == null ? "غير متوفر" : PRICE_LABELS[r.priceLevel],
                        r.distanceM,
                        r.location.lat,
                        r.location.lng,
                        SOURCE_LABEL[r.source],
                      ])
                    )
                  }
                >
                  <Download size={13} /> CSV
                </Btn>
              }
            />
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
              {(
                [
                  ["all", `كل ${P}`],
                  ["high", "مرتفعة التقييم"],
                  ...(relatedCount ? [["related", `ذات صلة غير محتسبة (${relatedCount})`]] : []),
                ] as [Filter, string][]
              ).map(([k, l]) => (
                <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={filter === k ? "font-bold text-ink underline decoration-blue decoration-2 underline-offset-[6px]" : "text-mute hover:text-ink"}>
                  {l}
                </button>
              ))}
              <span className="ms-auto flex gap-2 text-dim">
                ترتيب:
                {(
                  [
                    ["distance", "المسافة"],
                    ["rating", "التقييم"],
                    ["count", "عدد التقييمات"],
                  ] as [Sort, string][]
                ).map(([k, l]) => (
                  <button key={k} onClick={() => setSort(k)} aria-pressed={sort === k} className={sort === k ? "text-ink" : "hover:text-ink"}>
                    {l}
                  </button>
                ))}
              </span>
            </div>
            <p className="text-[11px] text-dim">
              «مرتفع التقييم» = تقييم ≥ {HIGH_RATED.minRating} مع {HIGH_RATED.minCount} تقييم فأكثر. عدد التقييمات ليس عدد مراجعات مكتوبة.
            </p>
            <ol className="border-t border-line">
              {list.map((r, i) => (
                <li key={r.id}>
                  <button
                    onClick={() => onSelect(selectedId === r.id ? null : r.id)}
                    className={`grid w-full grid-cols-[22px_1fr_auto] items-start gap-2 border-b border-line2 py-2.5 text-start ${selectedId === r.id ? "bg-s2" : "hover:bg-s1"}`}
                  >
                    <span className="num pt-0.5 text-[11px] text-dim">{String(i + 1).padStart(2, "0")}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`inline-block size-2.5 shrink-0 rounded-full ${r.role === "indirect" ? "border-2 border-[#bdbbe6] bg-navy" : "bg-blue"} ${isHighRated(r) ? "ring-2 ring-white" : ""}`}
                          aria-hidden="true"
                        />
                        <span className="truncate text-[13px] font-medium">{r.name || "الاسم غير متوفر"}</span>
                      </span>
                      <span className="mt-0.5 block text-[11px] text-dim">
                        {r.role === "direct" ? "محتسب" : "غير محتسب"} · <span className="num">{r.distanceM.toLocaleString("en-US")}</span> م
                        {r.priceLevel != null && ` · ${PRICE_LABELS[r.priceLevel]}`}
                      </span>
                    </span>
                    <span className="text-end">
                      <span className="num block text-[14px] font-bold">{r.rating == null ? <span className="text-[11px] font-normal text-mute [font-family:var(--font-ar)]">غير متوفر</span> : r.rating.toFixed(1)}</span>
                      {r.ratingCount != null && <span className="num block text-[10.5px] text-dim">{r.ratingCount.toLocaleString("en-US")}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {list.length === 0 && <div className="text-[12.5px] text-mute">لا توجد منشآت ضمن هذا التصفية.</div>}
            {selectedId && list.find((r) => r.id === selectedId)?.mapsUri && (
              <a className="flex items-center gap-1 text-[12px] text-blue" href={list.find((r) => r.id === selectedId)!.mapsUri!} target="_blank" rel="noreferrer">
                فتح المنشأة المحددة لدى المصدر <ExternalLink size={12} />
              </a>
            )}
            <div className="text-[10.5px] text-dim">المصدر: {src}{a.dataset.provider !== "osm" ? " · Google Maps" : " · © OpenStreetMap contributors"}</div>
          </section>
        </>
      )}
    </div>
  );
}

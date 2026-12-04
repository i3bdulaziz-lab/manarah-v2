"use client";

import { Download, X } from "lucide-react";
import { activityById } from "@/lib/activities";
import { SOURCE_LABEL } from "@/lib/stats";
import type { Analysis } from "@/lib/types";
import { RadialPlot } from "../charts";
import { downloadCsv } from "../csv";
import { Btn, Empty, Notice, SectionHead } from "../ui";

const SITE_COLORS = ["#33A0D1", "#7d7ad6", "#FFFFFF", "#A0A0A0"];
const ROWS: { key: string; better: "high" | "low" | null }[] = [
  { key: "competitors_detected", better: null },
  { key: "competitors_indirect", better: null },
  { key: "competitor_density", better: null },
  { key: "nearest_competitor", better: null },
  { key: "median_distance", better: null },
  { key: "avg_rating", better: null },
  { key: "weighted_rating", better: null },
  { key: "low_rated_share", better: null },
  { key: "high_rated_count", better: null },
  { key: "rating_count_total", better: null },
  { key: "clustering_index", better: null },
  { key: "facilities_count", better: null },
  { key: "transit_count", better: null },
];

export default function CompareView({ items, onOpen, onRemove }: { items: Analysis[]; onOpen: (a: Analysis) => void; onRemove: (id: string) => void }) {
  if (!items.length)
    return (
      <div className="mx-auto max-w-3xl p-8">
        <Empty title="لا توجد مواقع للمقارنة">حلّل موقعًا ثم اختر «إضافة إلى المقارنة». يمكن مقارنة حتى أربعة مواقع.</Empty>
      </div>
    );

  const activities = new Set(items.map((a) => a.study.activityId));
  const radii = new Set(items.map((a) => a.study.radiusM));
  const providers = new Set(items.map((a) => a.dataset.provider === "osm" ? "osm" : "google"));
  const issues: string[] = [];
  if (activities.size > 1) issues.push("المواقع تختلف في النشاط التجاري.");
  if (radii.size > 1) issues.push("المواقع تختلف في نطاق الدراسة.");
  if (providers.size > 1) issues.push("المواقع تعتمد على مصادر بيانات مختلفة (Google وOpenStreetMap) بتغطية وحقول مختلفة.");
  const comparable = issues.length === 0;
  const scored = items.filter((a) => a.suitability.status === "ok");
  const leader = comparable && scored.length === items.length && items.length > 1 ? [...scored].sort((x, y) => y.suitability.total! - x.suitability.total!)[0] : null;
  const val = (a: Analysis, k: string) => a.stats.metrics.find((m) => m.key === k) ?? null;

  const exportCsv = () =>
    downloadCsv(
      "manarah-comparison.csv",
      ["المؤشر", ...items.map((a) => a.study.label)],
      [
        ["النشاط", ...items.map((a) => activityById(a.study.activityId).label)],
        ["نطاق الدراسة (م)", ...items.map((a) => a.study.radiusM)],
        ["المصدر", ...items.map((a) => SOURCE_LABEL[a.dataset.provider])],
        ["وقت الجلب", ...items.map((a) => a.dataset.retrievedAt)],
        ["مؤشر الملاءمة المكانية", ...items.map((a) => (a.suitability.status === "ok" ? a.suitability.total! : "غير كافٍ"))],
        ["اكتمال البيانات %", ...items.map((a) => a.stats.completeness.score)],
        ...ROWS.map((r) => [val(items[0], r.key)?.label ?? r.key, ...items.map((a) => val(a, r.key)?.value ?? "غير متوفر")]),
      ]
    );

  return (
    <div className="mx-auto max-w-[1280px] space-y-10 px-5 py-8 lg:px-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <div className="tag">SITE COMPARISON — {String(items.length).padStart(2, "0")} / 04</div>
          <h1 className="mt-2 text-[40px] font-[900] leading-none">مقارنة المواقع</h1>
        </div>
        <Btn variant="line" onClick={exportCsv}>
          <Download size={14} /> تصدير الجدول (CSV)
        </Btn>
      </header>

      {items.length < 2 ? (
        <Notice tone="muted">أضف موقعًا آخر على الأقل للمقارنة: حلّل موقعًا جديدًا ثم اختر «إضافة إلى المقارنة».</Notice>
      ) : !comparable ? (
        <Notice tone="risk">
          <div className="font-bold">المقارنة غير متكافئة — لا يتم ترتيب المواقع</div>
          <ul className="mt-1 list-disc ps-4 text-mute">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </Notice>
      ) : leader ? (
        <div className="grid gap-6 border-s-2 border-blue bg-s1 p-5 md:grid-cols-[auto_1fr] md:items-center">
          <div className="num text-[56px] font-bold leading-none">{leader.suitability.total}</div>
          <div>
            <div className="text-[12px] text-mute">الأعلى في مؤشر الملاءمة المكانية الاستكشافي</div>
            <div className="text-[20px] font-bold">{leader.study.label}</div>
            <div className="mt-1 text-[12px] text-dim">المؤشر وصفي ويقارن ما رُصد فقط؛ لا يعني أن الموقع أفضل استثماريًا قبل استكمال البيانات غير المتوفرة.</div>
          </div>
        </div>
      ) : (
        <Notice tone="muted">لا يُحدَّد موقع متقدم لأن مؤشر الملاءمة غير متوفر لبعض المواقع بسبب نقص البيانات.</Notice>
      )}

      <section className="space-y-4">
        <SectionHead no="01" title="المؤشرات جنبًا إلى جنب" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line">
                <th className="w-56 py-3 text-start font-normal text-mute">المؤشر</th>
                {items.map((a, i) => (
                  <th key={a.id} className="py-3 pe-4 text-start align-top">
                    <div className="flex items-start justify-between gap-2">
                      <button onClick={() => onOpen(a)} className="text-start hover:text-blue">
                        <span className="mb-1 block h-[3px] w-8" style={{ background: SITE_COLORS[i] }} />
                        <span className="block font-bold">{a.study.label}</span>
                        <span className="block text-[11px] font-normal text-dim">
                          {activityById(a.study.activityId).label} · <span className="num">{a.study.radiusM}</span> م · {a.dataset.provider === "osm" ? "OSM" : "Google"}
                        </span>
                      </button>
                      <button onClick={() => onRemove(a.id)} aria-label="إزالة من المقارنة" className="text-dim hover:text-red">
                        <X size={14} />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line bg-s1">
                <td className="py-3 font-bold">مؤشر الملاءمة المكانية</td>
                {items.map((a) => (
                  <td key={a.id} className="py-3 pe-4">
                    {a.suitability.status === "ok" ? <span className="num text-[22px] font-bold">{a.suitability.total}</span> : <span className="text-[12px] text-mute">البيانات غير كافية</span>}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-line2">
                <td className="py-2.5 text-mute">اكتمال البيانات</td>
                {items.map((a) => (
                  <td key={a.id} className="num py-2.5 pe-4">
                    {a.stats.completeness.score}%
                  </td>
                ))}
              </tr>
              {ROWS.map((r) => {
                const ms = items.map((a) => val(a, r.key));
                const nums = ms.map((m) => m?.value).filter((x): x is number => x != null);
                const max = Math.max(...nums, 0);
                return (
                  <tr key={r.key} className="border-b border-line2">
                    <td className="py-2.5 text-mute">{ms[0]?.label}</td>
                    {ms.map((m, i) => (
                      <td key={i} className="py-2.5 pe-4">
                        {m?.value == null ? (
                          <span className="text-[12px] text-dim">غير متوفر</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="num w-16 font-semibold">{m.display}</span>
                            {max > 0 && (
                              <span className="h-[6px] flex-1 bg-s2">
                                <span className="block h-full" style={{ width: `${(m.value / max) * 100}%`, background: SITE_COLORS[i] }} />
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11.5px] text-dim">الأشرطة نسبية داخل كل صف. ارتفاع الرقم ليس أفضل أو أسوأ بالضرورة: ارتفاع الكثافة يعني منافسة أكبر، وانخفاض التقييمات قد يعني فجوة جودة.</p>
      </section>

      <section className="space-y-4">
        <SectionHead no="02" title="التوزيع الجغرافي للمنشآت المطابقة" />
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((a, i) => (
            <div key={a.id} className="border-t-2 pt-3" style={{ borderColor: SITE_COLORS[i] }}>
              <div className="mb-2 text-[13px] font-bold">{a.study.label}</div>
              <RadialPlot records={a.dataset.records} radiusM={a.study.radiusM} size={220} />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <SectionHead no="03" title="الأبعاد التحليلية" />
        <div className="grid gap-6 md:grid-cols-2">
          {items[0].suitability.dimensions.map((d) => (
            <div key={d.key}>
              <div className="mb-2 flex justify-between text-[13px]">
                <span className="font-medium">{d.label}</span>
                <span className="num text-[11px] text-dim">وزن {Math.round(d.weight * 100)}%</span>
              </div>
              <div className="space-y-1.5">
                {items.map((a, i) => {
                  const s = a.suitability.dimensions.find((x) => x.key === d.key)?.score ?? null;
                  return (
                    <div key={a.id} className="grid grid-cols-[1fr_44px] items-center gap-2">
                      <div className="h-[8px] bg-s2">{s != null && <div className="h-full" style={{ width: `${s}%`, background: SITE_COLORS[i] }} />}</div>
                      <span className="num text-end text-[12px]">{s ?? "—"}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2 text-[12px] text-mute">
        <SectionHead no="04" title="المصادر وحدود المقارنة" />
        {items.map((a) => (
          <div key={a.id}>
            <b className="text-ink">{a.study.label}:</b> {SOURCE_LABEL[a.dataset.provider]} — <span className="num">{new Date(a.dataset.retrievedAt).toLocaleString("en-GB")}</span>
            {a.dataset.queries.some((q) => q.capped) && " — بلغ حد النتائج في بعض الطلبات"}
          </div>
        ))}
      </section>
    </div>
  );
}

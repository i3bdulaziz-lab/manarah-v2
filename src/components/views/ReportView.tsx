"use client";
// التقرير التحليلي — تصميم تحريري قابل للطباعة/التصدير PDF (A4، Tajawal، RTL).
// لا يتضمن صورًا للخرائط أو محتوى طرف ثالث غير مصرح؛ الرسوم مبنية من البيانات المسترجعة.
import { Printer } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { FACILITY_LABELS, PRICE_LABELS, activityById } from "@/lib/activities";
import { UNAVAILABLE_DATA } from "@/lib/ai/context";
import { fmtCoord } from "@/lib/geo";
import { VERIFICATION_STEPS, ruleObservations } from "@/lib/observations";
import { HIGH_RATED, SOURCE_LABEL, competitorsOf, relatedOf, resultLimit } from "@/lib/stats";
import { WEIGHTS } from "@/lib/suitability";
import type { Analysis } from "@/lib/types";
import { BrandMark, RacingLine, TrackCurve } from "../Brand";
import { Btn, Empty } from "../ui";
import type { InsightsState } from "./InsightsView";

const P = "#141414";

export default function ReportView({ a, insights, comparison }: { a: Analysis | null; insights?: InsightsState; comparison: Analysis[] }) {
  if (!a)
    return (
      <div className="mx-auto max-w-3xl p-8">
        <Empty title="لا يوجد تحليل لإعداد التقرير">التقرير يُبنى من جلسة تحليل فعلية فقط.</Empty>
      </div>
    );
  const ins = insights?.status === "ok" ? insights.data : undefined;
  const C = competitorsOf(a.dataset);
  const top = [...C].sort((x, y) => (y.ratingCount ?? -1) - (x.ratingCount ?? -1)).slice(0, 12);
  const m = (k: string) => a.stats.metrics.find((x) => x.key === k)!;
  const others = comparison.filter((c) => c.id !== a.id);
  const date = new Date(a.createdAt).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { year: "numeric", month: "long", day: "numeric" });

  return (
    <div className="print-root min-h-full bg-[#0f0f0f] py-8">
      <div className="no-print mx-auto mb-6 flex max-w-[210mm] items-center justify-between px-2">
        <div>
          <div className="tag">ANALYTICAL REPORT</div>
          <div className="mt-1 text-[22px] font-[800]">التقرير التحليلي</div>
        </div>
        <Btn variant="primary" onClick={() => window.print()}>
          <Printer size={15} /> تصدير PDF / طباعة
        </Btn>
      </div>

      <article className="paper mx-auto w-[210mm] max-w-full bg-white text-[#141414]" style={{ fontFamily: "var(--font-ar)" }}>
        {/* الغلاف */}
        <section className="relative flex min-h-[290mm] flex-col justify-between overflow-hidden px-[16mm] py-[16mm]" style={{ background: P, color: "#fff" }}>
          <div className="flex items-center justify-between text-[10px] tracking-[0.2em]" style={{ fontFamily: "var(--font-mono)" }} dir="ltr">
            <span>MANARAH / SITE ASSESSMENT</span>
            <span>{a.dataset.retrievedAt.slice(0, 10)}</span>
          </div>
          <div className="relative z-10">
            <div className="text-[12px] tracking-[0.2em] text-[#A0A0A0]" style={{ fontFamily: "var(--font-mono)" }} dir="ltr">
              COMMERCIAL LOCATION ASSESSMENT
            </div>
            <h1 className="mt-4 text-[54px] font-[900] leading-[1.05]">تقرير تقييم موقع تجاري</h1>
            <div className="mt-6 text-[24px] font-bold">{a.study.label}</div>
            <div className="mt-2 text-[15px] text-[#A0A0A0]">
              {activityById(a.study.activityId).label} · نطاق <span className="num">{a.study.radiusM.toLocaleString("en-US")}</span> م · {date}
            </div>
          </div>
          <TrackCurve className="pointer-events-none absolute inset-x-0 bottom-[34mm] h-[70mm] w-full opacity-90" />
          <div className="relative flex items-end justify-between">
            <div className="flex items-center gap-3">
              <BrandMark size={40} />
              <div>
                <div className="text-[22px] font-[900]">{BRAND.nameAr}</div>
                <div className="text-[10px] tracking-[0.3em] text-[#A0A0A0]" style={{ fontFamily: "var(--font-en)" }}>
                  {BRAND.nameEn}
                </div>
              </div>
            </div>
            <div className="text-[12px] text-[#A0A0A0]">{BRAND.taglineAr}</div>
          </div>
        </section>

        <div className="space-y-[10mm] px-[16mm] py-[14mm] text-[12.5px] leading-[1.85]">
          <RSection no="01" title="الملخص التنفيذي">
            {ins?.executiveSummary ? <p className="text-[14px] leading-[2]">{ins.executiveSummary}</p> : null}
            <ul className="mt-2 space-y-1">
              {ruleObservations(a).slice(0, 5).map((o) => (
                <li key={o.text} className="flex gap-2">
                  <span className="mt-[9px] h-[2px] w-3 shrink-0" style={{ background: BRAND.colors.lightBlue }} />
                  {o.text}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-[#555]">هذا تقييم استكشافي للمشهد التنافسي، وليس دراسة جدوى مالية.</p>
          </RSection>

          <RSection no="02" title="نطاق الدراسة">
            <Grid
              rows={[
                ["الموقع", a.study.label],
                ["الإحداثيات", fmtCoord(a.study.center)],
                ["النشاط التجاري", activityById(a.study.activityId).label],
                ["نطاق الدراسة", `${a.study.radiusM.toLocaleString("en-US")} م (دائرة)`],
                ["مصدر البيانات", SOURCE_LABEL[a.dataset.provider]],
                ["وقت الجلب", new Date(a.dataset.retrievedAt).toLocaleString("en-GB")],
              ]}
            />
          </RSection>

          <RSection no="03" title="المؤشرات الرئيسية">
            <div className="grid grid-cols-4 border-y border-[#ddd]">
              {["competitors_detected", "competitor_density", "weighted_rating", "nearest_competitor"].map((k, i) => (
                <div key={k} className={`py-4 ${i ? "border-s border-[#ddd] ps-4" : ""}`}>
                  <div className="text-[10.5px] text-[#666]">{m(k).label}</div>
                  <div className={`num mt-1 font-bold ${m(k).value == null ? "text-[12px] text-[#888]" : "text-[26px]"}`}>{m(k).value == null ? "غير متوفر" : m(k).display}</div>
                </div>
              ))}
            </div>
            <table className="mt-4 w-full border-collapse text-[11.5px]">
              <tbody>
                {a.stats.metrics.map((x) => (
                  <tr key={x.key} className="avoid-break border-b border-[#eee]">
                    <td className="py-1.5 pe-3">{x.label}</td>
                    <td className="num py-1.5 pe-3 font-semibold">{x.value == null ? "غير متوفر" : x.display}</td>
                    <td className="py-1.5 text-[10.5px] text-[#666]">{x.limitation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </RSection>

          <RSection no="04" title="مؤشر الملاءمة المكانية" pageBreak>
            {a.suitability.status === "ok" ? (
              <>
                <div className="flex items-end gap-4">
                  <span className="num text-[60px] font-bold leading-none">{a.suitability.total}</span>
                  <span className="pb-2 text-[14px] font-bold">{a.suitability.band} — من 100</span>
                </div>
                <table className="mt-3 w-full text-[11.5px]">
                  <tbody>
                    {a.suitability.dimensions.map((d) => (
                      <tr key={d.key} className="border-b border-[#eee]">
                        <td className="py-1.5">{d.label}</td>
                        <td className="num py-1.5">{Math.round(d.weight * 100)}%</td>
                        <td className="w-40 py-1.5">
                          <div className="h-[6px] bg-[#eee]">{d.score != null && <div className="h-full" style={{ width: `${d.score}%`, background: P }} />}</div>
                        </td>
                        <td className="num py-1.5 ps-2 font-bold">{d.score ?? "—"}</td>
                        <td className="py-1.5 ps-3 text-[10.5px] text-[#666]">{d.rationale}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className="border-s-2 ps-3" style={{ borderColor: BRAND.colors.red }}>
                <b>البيانات الحالية غير كافية لتقييم ملاءمة الموقع.</b>
                <ul className="mt-1 list-disc ps-5 text-[#555]">
                  {a.suitability.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-2 text-[10.5px] text-[#666]">مؤشر استكشافي لا يمثل احتمال نجاح أو عائدًا متوقعًا.</p>
          </RSection>

          <RSection no="05" title="المشهد التنافسي">
            <p className="mb-3 text-[12.5px]">
              عدد {activityById(a.study.activityId).label} المرصودة داخل الدائرة: <b className="num text-[15px]">{C.length}</b>
              {resultLimit(a.dataset).capped ? " (حد أدنى — بلغ المصدر الحد الأقصى للنتائج، والعدد لا يمثل حصرًا شاملًا)" : " (ما أرجعه المصدر، وليس حصرًا رسميًا)"}
              {relatedOf(a.dataset).length > 0 && `، ولا يشمل ${relatedOf(a.dataset).length} منشأة ذات صلة نوعها الأساسي مختلف`}.
              {top.length < C.length && ` يعرض الجدول أعلى ${top.length} حسب عدد التقييمات.`}
            </p>
            {top.length ? (
              <table className="w-full border-collapse text-[11.5px]">
                <thead>
                  <tr className="border-b-2 border-[#141414] text-[10.5px] text-[#555]">
                    <th className="py-1.5 text-start font-normal">المنشأة</th>
                    <th className="py-1.5 text-start font-normal">التقييم</th>
                    <th className="py-1.5 text-start font-normal">عدد التقييمات</th>
                    <th className="py-1.5 text-start font-normal">السعر</th>
                    <th className="py-1.5 text-start font-normal">المسافة</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((r) => (
                    <tr key={r.id} className="avoid-break border-b border-[#eee]">
                      <td className="py-1.5">{r.name || "غير متوفر"}</td>
                      <td className="num py-1.5">{r.rating?.toFixed(1) ?? "غير متوفر"}</td>
                      <td className="num py-1.5">{r.ratingCount?.toLocaleString("en-US") ?? "غير متوفر"}</td>
                      <td className="py-1.5">{r.priceLevel == null ? "غير متوفر" : PRICE_LABELS[r.priceLevel]}</td>
                      <td className="num py-1.5">{r.distanceM.toLocaleString("en-US")} m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>لم يتم العثور على نتائج ضمن نطاق البحث.</p>
            )}
            <p className="mt-2 text-[10.5px] text-[#666]">
              «مرتفع التقييم» = تقييم ≥ {HIGH_RATED.minRating} مع {HIGH_RATED.minCount} تقييم فأكثر. المسافات مستقيمة. المصدر: {SOURCE_LABEL[a.dataset.provider]}.
            </p>
            {a.stats.distributions.find((d) => d.key === "facilities")!.bins.length > 0 && (
              <div className="mt-3 text-[11.5px]">
                <b>المرافق المحيطة: </b>
                {a.stats.distributions
                  .find((d) => d.key === "facilities")!
                  .bins.map((b) => `${b.label} ${b.count}`)
                  .join(" · ")}
              </div>
            )}
          </RSection>

          {ins && (
            <RSection no="06" title="الملاحظات والفرص والمخاطر" pageBreak>
              {(
                [
                  ["ملاحظات تحليلية", ins.observations],
                  ["فرص التميز المحتملة", ins.opportunities],
                  ["المخاطر", ins.risks],
                  ["التوصيات", ins.recommendations],
                ] as const
              ).map(([t, list]) =>
                list.length ? (
                  <div key={t} className="avoid-break mb-3">
                    <div className="font-bold">{t}</div>
                    <ul className="mt-1 list-disc space-y-0.5 ps-5">
                      {list.map((x, i) => (
                        <li key={i}>{x.text}</li>
                      ))}
                    </ul>
                  </div>
                ) : null
              )}
              {ins.hypotheses.length > 0 && (
                <div className="avoid-break">
                  <div className="font-bold">فرضيات تحتاج تحققًا</div>
                  <ul className="mt-1 list-disc ps-5">
                    {ins.hypotheses.map((h, i) => (
                      <li key={i}>
                        {h.text} — <span className="text-[#555]">{h.howToVerify}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </RSection>
          )}

          {others.length > 0 && (
            <RSection no="07" title="مقارنة المواقع">
              <table className="w-full text-[11.5px]">
                <thead>
                  <tr className="border-b-2 border-[#141414] text-[10.5px] text-[#555]">
                    <th className="py-1.5 text-start font-normal">الموقع</th>
                    <th className="py-1.5 text-start font-normal">الملاءمة</th>
                    <th className="py-1.5 text-start font-normal">المنشآت المطابقة</th>
                    <th className="py-1.5 text-start font-normal">التقييم الموزون</th>
                    <th className="py-1.5 text-start font-normal">المصدر</th>
                  </tr>
                </thead>
                <tbody>
                  {[a, ...others].map((x) => (
                    <tr key={x.id} className="border-b border-[#eee]">
                      <td className="py-1.5">{x.study.label}</td>
                      <td className="num py-1.5">{x.suitability.total ?? "غير كافٍ"}</td>
                      <td className="num py-1.5">{x.stats.metrics.find((k) => k.key === "competitors_detected")?.display}</td>
                      <td className="num py-1.5">{x.stats.metrics.find((k) => k.key === "weighted_rating")?.display}</td>
                      <td className="py-1.5">{x.dataset.provider === "osm" ? "OSM" : "Google"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </RSection>
          )}

          <RSection no="08" title="المعلومات غير المتوفرة وحدود التحليل" pageBreak={!others.length && !ins}>
            <ul className="list-disc space-y-0.5 ps-5">
              {UNAVAILABLE_DATA.map((x) => (
                <li key={x}>{x}</li>
              ))}
              {a.dataset.queries.some((q) => q.capped) && <li>بلغ المصدر حد النتائج في بعض الطلبات؛ قد توجد منشآت لم تُرصد.</li>}
              <li>نتائج المصدر ليست حصرًا رسميًا للمنشآت، والمسافات خطوط مستقيمة وليست مسافات طرق.</li>
            </ul>
            <div className="mt-3 font-bold">خطوات تحقق مقترحة</div>
            <ol className="list-decimal space-y-0.5 ps-5">
              {VERIFICATION_STEPS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </RSection>

          <RSection no="09" title="المنهجية ومصادر البيانات">
            <p>
              تُجلب المنشآت من {SOURCE_LABEL[a.dataset.provider]} داخل دائرة الدراسة، وتُزال المكررات بالمعرّف. تُحسب المؤشرات بمعادلات ثابتة
              (المسافة بصيغة Haversine، ومؤشر التجمع Clark–Evans، والتقييم الموزون بعدد التقييمات). أوزان مؤشر الملاءمة:{" "}
              {Object.entries(WEIGHTS)
                .map(([k, w]) => `${a.suitability.dimensions.find((d) => d.key === k)?.label} ${Math.round(w.w * 100)}%`)
                .join("، ")}
              .
            </p>
            <p className="mt-2 text-[10.5px] text-[#666]">
              {a.dataset.provider === "osm" ? "بيانات المنشآت © OpenStreetMap contributors، مرخّصة بموجب ODbL." : "بيانات المنشآت: Google Maps (Places API)."}{" "}
              المرافق المرصودة: {Object.values(FACILITY_LABELS).join("، ")}.
            </p>
          </RSection>

          <footer className="flex items-center justify-between border-t border-[#ddd] pt-4 text-[10px] text-[#666]">
            <span className="flex items-center gap-2">
              <RacingLine className="w-8" thickness={1.5} gap={1.5} />
              {BRAND.nameAr} — {BRAND.descriptionAr}
            </span>
            <span className="num">{new Date().toISOString().slice(0, 10)}</span>
          </footer>
        </div>
      </article>
    </div>
  );
}

function RSection({ no, title, children, pageBreak }: { no: string; title: string; children: React.ReactNode; pageBreak?: boolean }) {
  return (
    <section className={pageBreak ? "page-break" : ""}>
      <div className="mb-3 flex items-baseline gap-3 border-b-2 border-[#141414] pb-1.5">
        <span className="num text-[11px] text-[#888]">{no}</span>
        <h2 className="text-[17px] font-[800]">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Grid({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 border-b border-[#eee] py-1">
          <dt className="text-[#666]">{k}</dt>
          <dd className="text-end font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

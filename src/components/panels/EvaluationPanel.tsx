"use client";

import { useState } from "react";
import { REF, WEIGHTS, MIN_COMPETITORS, MIN_RATED, MIN_COMPLETENESS } from "@/lib/suitability";
import type { Analysis, Metric } from "@/lib/types";
import { BigNumber, Completeness, MetricLine, ScoreBar } from "../charts";
import { Empty, Notice, SectionHead } from "../ui";

export default function EvaluationPanel({ a }: { a: Analysis | null }) {
  const [inspect, setInspect] = useState<Metric | null>(null);
  const [method, setMethod] = useState(false);
  if (!a)
    return (
      <div className="p-5">
        <Empty title="لا يوجد تحليل بعد">حدّد الموقع والنشاط من «استكشاف السوق» ثم ابدأ التحليل.</Empty>
      </div>
    );
  const s = a.suitability;
  const m = (k: string) => a.stats.metrics.find((x) => x.key === k)!;

  return (
    <div className="space-y-7 p-5">
      <div>
        <div className="tag">SITE ASSESSMENT</div>
        <h2 className="mt-1 text-[22px] font-[800]">تقييم الموقع</h2>
        <p className="mt-1 text-[12.5px] text-mute">{a.study.label}</p>
      </div>

      <section className="space-y-4">
        <SectionHead no="01" title="مؤشر الملاءمة المكانية" aside={<span className="text-[11px] text-dim">استكشافي</span>} />
        {s.status === "ok" ? (
          <>
            <div className="flex items-end gap-4">
              <span className="num text-[64px] font-bold leading-[0.85]">{s.total}</span>
              <div className="pb-1">
                <div className="text-[11px] text-mute">من 100</div>
                <div className="text-[15px] font-bold">{s.band}</div>
              </div>
            </div>
            <ScoreBar value={s.total} />
            <p className="text-[11.5px] leading-relaxed text-dim">
              مؤشر وصفي لمقارنة المواقع بنفس المنهجية، وليس احتمال نجاح ولا تقديرًا للعائد أو الربحية.
            </p>
          </>
        ) : (
          <Notice tone="risk">
            <div className="font-bold">البيانات الحالية غير كافية لتقييم ملاءمة الموقع.</div>
            <ul className="mt-1.5 list-disc space-y-1 ps-4 text-mute">
              {s.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </Notice>
        )}
        {s.status === "ok" && s.reasons.map((r) => <Notice key={r} tone="muted">{r}</Notice>)}
        <div className="space-y-3.5">
          {s.dimensions.map((d) => (
            <div key={d.key}>
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="font-medium">{d.label}</span>
                <span className="flex items-baseline gap-2">
                  <span className="num text-[10.5px] text-dim">وزن {Math.round(d.weight * 100)}%</span>
                  <span className={`num font-bold ${d.score == null ? "text-[11.5px] text-mute [font-family:var(--font-ar)]" : ""}`}>{d.score == null ? "غير متوفر" : d.score}</span>
                </span>
              </div>
              <div className="mt-1.5">
                <ScoreBar value={d.score} color={d.score == null ? undefined : "var(--color-ink)"} />
              </div>
              <div className="mt-1 text-[11.5px] leading-relaxed text-mute">{d.rationale}</div>
            </div>
          ))}
        </div>
        <button onClick={() => setMethod((x) => !x)} className="text-[12.5px] text-blue hover:underline" aria-expanded={method}>
          {method ? "إخفاء المنهجية" : "عرض المنهجية والأوزان"}
        </button>
        {method && (
          <div className="space-y-3 border border-line p-4 text-[12px] leading-relaxed text-ink/85">
            <p>كل بُعد يُحوَّل إلى درجة من 0 إلى 100، ثم يُجمع بالأوزان. الأوزان ثابتة ولا تتغير حسب الموقع.</p>
            <ul className="space-y-2">
              {Object.entries(WEIGHTS).map(([k, w]) => (
                <li key={k}>
                  <span className="num font-bold">{Math.round(w.w * 100)}%</span> — {s.dimensions.find((d) => d.key === k)?.label}: <span className="text-mute">{w.why}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t border-line pt-2 text-mute">
              <div>البيئة التنافسية = 100 × (1 − كثافة المنشآت المطابقة ÷ {REF.densityCeiling}) × (1 − 0.4 × نسبة مرتفعي التقييم)</div>
              <div>فجوة الجودة = 100 × (0.6 × (4.6 − التقييم الموزون) ÷ 1.0 + 0.4 × نسبة من دون 4.0 ÷ 50%)</div>
              <div>المرافق المحيطة = 100 × (كثافة المرافق ÷ {REF.facilityDensityFull})</div>
              <div>التباعد = 100 × (مسافة أقرب منشأة مطابقة ÷ ربع نصف القطر)</div>
              <div>الوصول = 100 × (محطات النقل ÷ {REF.transitFull})</div>
              <div>تُقص كل نتيجة بين 0 و100. القيم المرجعية للتطبيع وليست معايير سوقية.</div>
            </div>
            <div className="border-t border-line pt-2 text-mute">
              شروط الحساب: {MIN_COMPETITORS} منشآت مطابقة على الأقل، و{MIN_RATED} بتقييمات (إن كان المصدر يوفرها)، واكتمال بيانات ≥ {MIN_COMPLETENESS}%، وبُعد مفقود واحد كحد أقصى (يُعاد توزيع وزنه).
            </div>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <SectionHead no="02" title="المؤشرات الرئيسية" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-5">
          <BigNumber label={m("competitors_detected").label} value={m("competitors_detected").display} sub={m("competitors_indirect").value ? `+${m("competitors_indirect").display} ذات صلة غير محتسبة` : undefined} />
          <BigNumber label={m("competitor_density").label} value={m("competitor_density").display} unit="/كم²" />
          <BigNumber label={m("weighted_rating").label} value={m("weighted_rating").display} unit="من 5" />
          <BigNumber label={m("nearest_competitor").label} value={m("nearest_competitor").value == null ? "غير متوفر" : String(m("nearest_competitor").value!.toLocaleString("en-US"))} unit="م" />
        </div>
      </section>

      <section className="space-y-2">
        <SectionHead no="03" title="كل المؤشرات المحسوبة" aside={<span className="text-[11px] text-dim">اضغط لعرض المعادلة</span>} />
        <div>
          {a.stats.metrics.map((x) => (
            <div key={x.key}>
              <MetricLine m={x} onInspect={(mm) => setInspect(inspect?.key === mm.key ? null : mm)} />
              {inspect?.key === x.key && <MetricDetail m={x} />}
            </div>
          ))}
        </div>
      </section>

      <section>
        <Completeness score={a.stats.completeness.score} items={a.stats.completeness.items} />
      </section>
    </div>
  );
}

export function MetricDetail({ m }: { m: Metric }) {
  return (
    <dl className="space-y-1.5 bg-s1 px-3 py-3 text-[11.5px] leading-relaxed">
      {(
        [
          ["المعادلة", m.formula],
          ["المدخلات", m.inputs],
          ["المصدر", m.source],
          ["التغطية", m.coverage ? `${m.coverage.available} من ${m.coverage.total}` : "—"],
          ["التفسير", m.interpretation],
          ["الحدود", m.limitation],
        ] as const
      ).map(([k, v]) => (
        <div key={k} className="grid grid-cols-[64px_1fr] gap-2">
          <dt className="text-dim">{k}</dt>
          <dd className="text-ink/85">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
